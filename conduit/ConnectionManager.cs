using System;

namespace Conduit
{
    /**
     * Follows League starting and stopping. Phones connect to this PC directly through the LocalRelay
     * (there is no cloud hub), and are only accepted while League runs. When League closes, every
     * phone is disconnected and League listeners are dropped.
     */
    class ConnectionManager
    {
        private readonly LeagueConnection league;

        public LocalRelay Relay { get; }

        /**
         * Raised (on a background thread) when League starts or stops, or a phone connects or disconnects.
         */
        public event Action StatusChanged;

        public bool IsLeagueRunning => league.IsConnected;

        /**
         * Whether a League client process was found, even if we are not connected to it (yet).
         */
        public bool IsLeagueDetected => league.IsDetected;

        public ConnectionManager(App app)
        {
            league = new LeagueConnection();
            Relay = new LocalRelay(league);
            Relay.PhonesChanged += () => StatusChanged?.Invoke();

            league.OnConnected += () =>
            {
                DebugLogger.Global.WriteMessage("ConnectionManager is connected to League of Legends.");
                StatusChanged?.Invoke();
                app.ShowNotification("Connected to League. Click here for instructions on how to control your League client from your phone.");
            };

            league.OnDisconnected += () =>
            {
                DebugLogger.Global.WriteMessage("ConnectionManager is disconnected from League of Legends.");
                Relay.DisconnectAll();
                league.ClearAllListeners();
                StatusChanged?.Invoke();
            };
        }
    }
}
