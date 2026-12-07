using System;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Conduit
{
    /**
     * Class responsible for monitoring League and automatically connecting to Rift when needed.
     * This class is also responsible for requesting/storing JWTs from rift and ensuring that they
     * remain valid. All actual messaging is left to Hub/MobileConnectionHandler.
     */
    class ConnectionManager
    {
        private static readonly HttpClient httpClient = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };

        // After a disconnect we first reconnect immediately. Every further failure doubles the delay, up to the
        // maximum, with random jitter so that all Conduit instances don't hit a restarted Rift at the same moment.
        private static readonly TimeSpan MIN_RECONNECT_DELAY = TimeSpan.FromSeconds(2);
        private static readonly TimeSpan MAX_RECONNECT_DELAY = TimeSpan.FromSeconds(60);

        // Guards all mutable state below. Connect, Close and reconnects run on different threads.
        private readonly object sync = new object();

        private App app;
        private LeagueConnection league;
        private HubConnectionHandler hubConnectionHandler;
        private bool isNewLaunch = true;
        private bool isConnecting = false;
        private int failedAttempts = 0;

        // Incremented by Close, so that a connection attempt that was running at that moment is discarded.
        private int generation = 0;
        private CancellationTokenSource reconnectCancellationTokenSource;

        public ConnectionManager(App app)
        {
            this.app = app;
            this.league = new LeagueConnection();

            // Hook up league events.
            league.OnConnected += () =>
            {
                DebugLogger.Global.WriteMessage($"ConnectionManager is connected to League of Legends.");
                lock (sync) isNewLaunch = true;
                Connect();
            };
            league.OnDisconnected += () =>
            {
                DebugLogger.Global.WriteMessage($"ConnectionManager is disconnected from League of Legends.");
                Close();
            };
        }

        /**
         * Connects to the hub in the background. Does nothing if there already is a hub connection
         * or a connection attempt. Will cancel a pending reconnection if there is one. This method is
         * not guaranteed to connect on first try: failures queue a reconnect.
         */
        public void Connect()
        {
            _ = ConnectAsync();
        }

        private async Task ConnectAsync()
        {
            int attemptGeneration;
            lock (sync)
            {
                if (hubConnectionHandler != null || isConnecting) return;
                if (!league.IsConnected) return;

                isConnecting = true;
                attemptGeneration = generation;

                // Cancel pending reconnect if there is one.
                CancelPendingReconnect();
            }

            HubConnectionHandler handler = null;
            try
            {
                DebugLogger.Global.WriteMessage("Connecting to Rift...");

                // First startup: we don't have a token yet.
                if (string.IsNullOrEmpty(Persistence.GetHubToken())) await RegisterAsync();

                try
                {
                    handler = await OpenHubAsync();
                }
                catch (UnauthorizedAccessException)
                {
                    // Our token is no longer valid. Request a new one and try once more.
                    DebugLogger.Global.WriteMessage("Rift rejected our hub token, requesting a new one.");
                    await RegisterAsync();
                    handler = await OpenHubAsync();
                }

                bool showNotification;
                lock (sync)
                {
                    isConnecting = false;

                    // We were closed (e.g. League exited) while connecting. Throw away this connection.
                    if (attemptGeneration != generation || !league.IsConnected)
                    {
                        DebugLogger.Global.WriteMessage("Discarding Rift connection that finished after we were closed.");
                        handler.Close();
                        return;
                    }

                    hubConnectionHandler = handler;
                    failedAttempts = 0;
                    showNotification = isNewLaunch;
                    isNewLaunch = false;
                }

                handler.OnClose += () => OnHubClosed(handler);

                // The connection may have dropped before we subscribed to OnClose.
                if (!handler.IsOpen)
                {
                    OnHubClosed(handler);
                    return;
                }

                if (showNotification)
                {
                    DebugLogger.Global.WriteMessage($"Creating New Launch popup.");
                    app.ShowNotification("Connected to League. Click here for instructions on how to control your League client from your phone.");
                }
            }
            catch (Exception e)
            {
                DebugLogger.Global.WriteError($"Connection to Rift failed, an exception occurred: {e}");
                handler?.Close();

                bool stillWanted;
                lock (sync)
                {
                    isConnecting = false;
                    stillWanted = attemptGeneration == generation;
                }

                // Something happened that we didn't anticipate for. Just try again in a bit.
                if (stillWanted) ScheduleReconnect();
            }
        }

        /**
         * Opens a new hub connection with the current token.
         */
        private async Task<HubConnectionHandler> OpenHubAsync()
        {
            var handler = new HubConnectionHandler(league);

            try
            {
                await handler.ConnectAsync();
                return handler;
            }
            catch
            {
                handler.Close();
                throw;
            }
        }

        /**
         * Requests a new hub token for our public key and stores it.
         */
        private static async Task RegisterAsync()
        {
            DebugLogger.Global.WriteMessage($"Requesting hub token..");

            var payload = "{\"pubkey\":\"" + CryptoHelpers.ExportPublicKey() + "\"}";
            using (var responseBlob = await httpClient.PostAsync(Program.HUB + "/register", new StringContent(payload, Encoding.UTF8, "application/json")))
            {
                var response = SimpleJson.DeserializeObject<dynamic>(await responseBlob.Content.ReadAsStringAsync());
                if (!response["ok"]) throw new Exception("Could not receive JWT from Rift");

                Persistence.SetHubToken(response["token"]);
                DebugLogger.Global.WriteMessage($"Received a new hub token.");
            }
        }

        /**
         * Closes all connections _without_ queueing a reconnect. Also cancels a pending reconnect
         * and discards a connection attempt that is in progress.
         */
        public void Close()
        {
            DebugLogger.Global.WriteMessage("Disconnecting from rift.");

            HubConnectionHandler handler;
            lock (sync)
            {
                generation++;
                CancelPendingReconnect();

                handler = hubConnectionHandler;
                hubConnectionHandler = null;
            }

            // Already closed, don't error but just ignore.
            if (handler == null) return;

            // Clear entries.
            handler.Close();
            league.ClearAllListeners();
        }

        /**
         * Called when an established hub connection closes on its own. Queues a reconnect.
         */
        private void OnHubClosed(HubConnectionHandler handler)
        {
            lock (sync)
            {
                // Ignore connections we already replaced or closed ourselves.
                if (hubConnectionHandler != handler) return;
                hubConnectionHandler = null;
            }

            DebugLogger.Global.WriteWarning("Connection to Rift closed.");
            handler.Close();
            ScheduleReconnect();
        }

        /**
         * Queues a reconnect. The first one happens immediately, later ones back off exponentially.
         */
        private void ScheduleReconnect()
        {
            CancellationTokenSource cts;
            TimeSpan delay;

            lock (sync)
            {
                CancelPendingReconnect();
                cts = reconnectCancellationTokenSource = new CancellationTokenSource();

                if (failedAttempts == 0)
                {
                    delay = TimeSpan.Zero;
                }
                else
                {
                    var exponential = Math.Min(MAX_RECONNECT_DELAY.TotalMilliseconds, MIN_RECONNECT_DELAY.TotalMilliseconds * Math.Pow(2, failedAttempts - 1));
                    delay = TimeSpan.FromMilliseconds(exponential * (0.5 + Random.Shared.NextDouble() * 0.5));
                }

                failedAttempts++;
            }

            DebugLogger.Global.WriteWarning($"Reconnecting to Rift in {delay.TotalSeconds:0.0}s...");

            Task.Run(async () =>
            {
                try
                {
                    if (delay > TimeSpan.Zero) await Task.Delay(delay, cts.Token);
                }
                catch (OperationCanceledException)
                {
                    // Reconnect got cancelled (e.g. League closed or we connected through another path).
                    return;
                }

                if (!cts.IsCancellationRequested) await ConnectAsync();
            });
        }

        /**
         * Cancels the pending reconnect, if any. Must be called while holding the lock.
         */
        private void CancelPendingReconnect()
        {
            reconnectCancellationTokenSource?.Cancel();
            reconnectCancellationTokenSource = null;
        }
    }
}
