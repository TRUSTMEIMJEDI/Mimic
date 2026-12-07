using System;
using System.Collections.Generic;
using System.Net;
using System.Text.Json;
using System.Threading.Tasks;
using System.Web;

namespace Conduit
{
    /**
     * This class handles all connection with the hub and delegates any threaded messages to their
     * appropriate mobile connection handlers. This class is not responsible for ensuring that the JWT
     * is valid or keeping track of rift/league connection state. The wrapper class for this class, 
     * ConnectionManager, is in charge of reconnection and JWT registration.
     */
    class HubConnectionHandler
    {
        // Rift pings every 10s and answers our pings, so a connection that stays silent for this long is dead.
        private static readonly TimeSpan KEEP_ALIVE_TIMEOUT = TimeSpan.FromSeconds(20);

        // Guards connections, socket, league and hasClosed. HandleMessage runs on the Rift receive thread,
        // while Close can be called from the League thread.
        private readonly object sync = new object();

        private WebSocketConnection socket;
        private LeagueConnection league;
        private Dictionary<string, MobileConnectionHandler> connections = new Dictionary<string, MobileConnectionHandler>();

        public event Action OnClose;
        private bool hasClosed = false;

        public HubConnectionHandler(LeagueConnection league)
        {
            this.league = league;

            // Pass parameters in the URL.
            socket = new WebSocketConnection(
                Program.HUB_WS
                    + "?token=" + HttpUtility.UrlEncode(Persistence.GetHubToken())
                    + "&publicKey=" + HttpUtility.UrlEncode(CryptoHelpers.ExportPublicKey()),
                keepAliveTimeout: KEEP_ALIVE_TIMEOUT
            );

            socket.OnMessage += HandleMessage;
            socket.OnClose += () =>
            {
                // Invoke the close handler unless we explicitly triggered this closure.
                // Note that we invoke the event handler and close ourselves as well.
                // This means that in all cases, anyone listening to the closure event does
                // not have to close us. They only need to call Close on us if we want to
                // terminate a connection that is still stable.
                bool closedByUs;
                lock (sync) closedByUs = hasClosed;

                if (!closedByUs)
                {
                    Close();
                    OnClose?.Invoke();
                }
            };
        }

        /**
         * Whether the connection to the hub is currently open.
         */
        public bool IsOpen
        {
            get
            {
                lock (sync) return !hasClosed && socket != null && socket.IsOpen;
            }
        }

        /**
         * Opens the connection to the hub. Throws if it could not be opened. Throws an
         * UnauthorizedAccessException if Rift rejected our token.
         */
        public async Task ConnectAsync()
        {
            var current = socket;
            if (current == null) throw new InvalidOperationException("Connection was closed.");

            try
            {
                await current.ConnectAsync();
            }
            // Rift answers 401 for a missing/unknown token. Older Rift versions answer 400 for a malformed one.
            catch (Exception e) when (current.HandshakeStatusCode == HttpStatusCode.Unauthorized
                || current.HandshakeStatusCode == HttpStatusCode.Forbidden
                || current.HandshakeStatusCode == HttpStatusCode.BadRequest)
            {
                throw new UnauthorizedAccessException("Rift rejected our token.", e);
            }
        }

        /**
         * Closes the connection with the hub. Should be invoked when League closes.
         */
        public void Close()
        {
            WebSocketConnection closingSocket;
            List<MobileConnectionHandler> closingConnections;

            lock (sync)
            {
                if (hasClosed) return;
                hasClosed = true;

                closingSocket = socket;
                closingConnections = new List<MobileConnectionHandler>(connections.Values);

                // Release resources.
                socket = null;
                league = null;
                connections.Clear();
            }

            // Close the socket and call destructors for mobile connections outside of the lock.
            closingSocket?.Close();
            closingSocket?.Dispose();
            foreach (var connection in closingConnections) connection.OnClose();
        }

        private void HandleMessage(string data)
        {
            dynamic contents = SimpleJson.DeserializeObject(data);
            if (!(contents is JsonArray)) return;

            MobileConnectionHandler target;
            lock (sync)
            {
                // Messages can still arrive while we are closing.
                if (hasClosed) return;

                string peer = contents[1];

                // We got a new connection!
                if (contents[0] == (long) RiftOpcode.Open)
                {
                    if (connections.ContainsKey(peer)) return;

                    var hubSocket = socket;
                    connections.Add(peer, new MobileConnectionHandler(league, msg =>
                    {
                        hubSocket.Send("[" + (long) RiftOpcode.Reply + "," + JsonSerializer.Serialize(peer) + "," + msg + "]");
                    }));
                    return;
                }

                if (!connections.TryGetValue(peer, out target)) return;

                if (contents[0] == (long) RiftOpcode.Close)
                {
                    connections.Remove(peer);
                }
                else if (contents[0] != (long) RiftOpcode.Message)
                {
                    return;
                }
            }

            // Run the handlers outside of the lock, they may take a while (decryption, approval prompt).
            if (contents[0] == (long) RiftOpcode.Close) target.OnClose();
            else target.HandleMessage(contents[2]);
        }
    }

    /**
     * Represents an operation sent by the hub. Incomplete, contains only definitions we're interested in.
     */
    enum RiftOpcode : long
    {
        // New connection from mobile client.
        Open = 1,

        // New message from previously connected client.
        Message = 2,

        // Mobile client connection closed.
        Close = 3,

        // Send a message to a mobile connected peer.
        Reply = 7
    }
}
