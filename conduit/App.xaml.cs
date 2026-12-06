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
        private ConnectionManager manager;

        public App()
        {
            codeMenuItem = new ToolStripMenuItem
            {
                Enabled = false
            };

            var menu = new ContextMenuStrip();
            menu.Items.Add(new ToolStripMenuItem(Program.APP_NAME + " " + Program.VERSION)
            {
                Enabled = false
            });
            menu.Items.Add(codeMenuItem);
            menu.Items.Add(new ToolStripMenuItem("Settings", null, (sender, ev) =>
            {
                new AboutWindow().Show();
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
                    new AboutWindow().Show();
            };

            icon.BalloonTipClicked += (a, b) =>
            {
                new AboutWindow().Show();
            };

            // Remove the tray icon right away when quitting, instead of leaving it until the user hovers over it.
            Exit += (a, b) => icon.Dispose();

            manager = new ConnectionManager(this);
            Persistence.OnHubCodeChanged += UpdateCodeMenuItemText;
            UpdateCodeMenuItemText();

            // Unless we automatically launched at startup, display a bubble with info.
            if (!Persistence.LaunchesAtStartup())
            {
                ShowNotification("Mimic will run in the background. Click this notification or the Mimic icon in the system tray for more information and how to connect from your phone.");
            }
        }

        /**
         * Updates the code menu item with the current code, if it has changed.
         */
        private void UpdateCodeMenuItemText()
        {
            // The code can change from a background thread, but the menu belongs to the UI thread.
            if (!Dispatcher.CheckAccess())
            {
                Dispatcher.Invoke(UpdateCodeMenuItemText);
                return;
            }

            var code = Persistence.GetHubCode();
            if (code == null)
            {
                codeMenuItem.Text = "Start League to generate an access code!";
            }
            else
            {
                codeMenuItem.Text = "Access Code: " + code;
            }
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
