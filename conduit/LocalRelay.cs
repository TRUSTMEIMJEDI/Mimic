using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;

namespace Conduit
{
    /**
     * Does on this PC what Rift used to do in the cloud: phones on the local network open a WebSocket
     * to Conduit's own web server (wss://<this PC>:8443/mobile), ask for our public key with the access
     * code, and then exchange encrypted messages with a MobileConnectionHandler. The wire protocol is
     * Rift's mobile protocol, so the web interface works unchanged.
     *
     * Phones can only connect while League is running, like with Rift. When League closes, every
     * phone is disconnected (it reconnects on its own once League is back).
     */
    class LocalRelay
    {
        private const int MAX_MESSAGE_BYTES = 16 * 1024 * 1024;

        private readonly LeagueConnection league;

        // Guards peers.
        private readonly object sync = new object();
        private readonly HashSet<Peer> peers = new HashSet<Peer>();

        /**
         * Raised (on a background thread) when a phone connects or disconnects.
         */
        public event Action PhonesChanged;

        public LocalRelay(LeagueConnection league)
        {
            this.league = league;
        }

        /**
         * The number of phones connected with the right access code.
         */
        public int PhoneCount
        {
            get
            {
                lock (sync) return peers.Count(p => p.Handler != null);
            }
        }

        /**
         * The phones connected with the right access code, oldest first.
         */
        public IReadOnlyList<PhoneInfo> Phones
        {
            get
            {
                lock (sync)
                {
                    return peers
                        .Where(p => p.Handler != null)
                        .OrderBy(p => p.ConnectedAt)
                        .Select(p => new PhoneInfo(p.Id, p.Address, p.Handler?.Device ?? "", p.Handler?.Browser ?? "", p.ConnectedAt))
                        .ToList();
                }
            }
        }

        /**
         * Disconnects one phone. Returns false if no phone has that id (any more).
         */
        public bool Disconnect(string id)
        {
            Peer peer;
            lock (sync) peer = peers.FirstOrDefault(p => p.Id == id);
            if (peer == null) return false;

            // RunAsync notices the closed socket, removes the peer and raises PhonesChanged.
            DebugLogger.Global.WriteMessage("LocalRelay: disconnecting phone " + peer.Address + " on request.");

            // Without this, the phone would reconnect on its own right away (approved devices need no prompt).
            MobileConnectionHandler.Kick(peer.Handler?.Identity);
            peer.Close();
            return true;
        }

        /**
         * Disconnects every phone. Called when League closes.
         */
        public void DisconnectAll()
        {
            List<Peer> closing;
            lock (sync)
            {
                closing = new List<Peer>(peers);
                peers.Clear();
            }

            foreach (var peer in closing) peer.Close();
            if (closing.Count > 0) PhonesChanged?.Invoke();
        }

        /**
         * Runs one phone connection until it closes. Called by the web server after the WebSocket handshake.
         */
        public async Task RunAsync(WebSocket socket, string address)
        {
            var peer = new Peer(socket, address);
            lock (sync) peers.Add(peer);

            try
            {
                var sendLoop = peer.SendLoopAsync();
                await ReceiveLoopAsync(peer);
                peer.Close();
                await sendLoop;
            }
            finally
            {
                lock (sync) peers.Remove(peer);
                peer.Handler?.OnClose();
                peer.Close();
                if (peer.Handler != null) PhonesChanged?.Invoke();
            }
        }

        private async Task ReceiveLoopAsync(Peer peer)
        {
            var buffer = new byte[64 * 1024];

            while (peer.Socket.State == WebSocketState.Open)
            {
                // Read one whole text message.
                var message = new List<byte>();
                WebSocketReceiveResult result;
                do
                {
                    try
                    {
                        result = await peer.Socket.ReceiveAsync(new ArraySegment<byte>(buffer), CancellationToken.None);
                    }
                    catch (Exception ex) when (ex is WebSocketException || ex is System.IO.IOException || ex is ObjectDisposedException || ex is OperationCanceledException)
                    {
                        return;
                    }

                    if (result.MessageType == WebSocketMessageType.Close) return;
                    if (message.Count + result.Count > MAX_MESSAGE_BYTES) return;

                    message.AddRange(new ArraySegment<byte>(buffer, 0, result.Count));
                } while (!result.EndOfMessage);

                if (result.MessageType != WebSocketMessageType.Text) continue;

                if (!HandleMessage(peer, Encoding.UTF8.GetString(message.ToArray()))) return;
            }
        }

        /**
         * Handles one message from a phone. Returns false if the phone broke the protocol and should be dropped.
         */
        private bool HandleMessage(Peer peer, string data)
        {
            dynamic contents;
            try
            {
                contents = SimpleJson.DeserializeObject(data);
            }
            catch
            {
                return false;
            }

            if (!(contents is JsonArray) || contents.Count < 2) return false;

            long op;
            try
            {
                op = (long) contents[0];
            }
            catch
            {
                return false;
            }

            if (op == (long) RelayOpcode.Connect)
            {
                // Connecting twice on one socket is not allowed.
                if (peer.Handler != null) return false;

                // Like Rift: answer null if the code is wrong or League is not running, so the phone shows "computer offline".
                var code = contents[1] as string;
                if (code != Persistence.GetAccessCode() || !league.IsConnected)
                {
                    peer.Enqueue("[" + (long) RelayOpcode.ConnectPublicKey + ",null]");
                    return true;
                }

                var handler = new MobileConnectionHandler(league, msg => peer.Enqueue("[" + (long) RelayOpcode.Receive + "," + msg + "]"));
                handler.Identified += () => PhonesChanged?.Invoke();
                peer.Handler = handler;
                peer.Enqueue("[" + (long) RelayOpcode.ConnectPublicKey + "," + SimpleJson.SerializeObject(CryptoHelpers.ExportPublicKey()) + "]");
                PhonesChanged?.Invoke();
                return true;
            }

            if (op == (long) RelayOpcode.Send)
            {
                if (peer.Handler == null) return false;

                peer.Handler.HandleMessage(contents[1]);
                return true;
            }

            return false;
        }

        /**
         * One connected phone. Sends go through a queue with a single writer, since a WebSocket
         * allows only one send at a time and replies come from both the League and receive threads.
         */
        private class Peer
        {
            public readonly WebSocket Socket;
            public readonly string Id = Guid.NewGuid().ToString("N");
            public readonly string Address;
            public readonly DateTime ConnectedAt = DateTime.Now;
            public volatile MobileConnectionHandler Handler;

            private readonly Channel<string> outgoing = Channel.CreateUnbounded<string>(new UnboundedChannelOptions { SingleReader = true });
            private int closed;

            public Peer(WebSocket socket, string address)
            {
                Socket = socket;
                Address = address;
            }

            public void Enqueue(string message)
            {
                outgoing.Writer.TryWrite(message);
            }

            public async Task SendLoopAsync()
            {
                try
                {
                    await foreach (var message in outgoing.Reader.ReadAllAsync())
                    {
                        if (Socket.State != WebSocketState.Open) break;
                        await Socket.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(message)), WebSocketMessageType.Text, true, CancellationToken.None);
                    }
                }
                catch (Exception ex) when (ex is WebSocketException || ex is System.IO.IOException || ex is ObjectDisposedException || ex is OperationCanceledException)
                {
                    // The phone went away.
                }
            }

            /**
             * Stops sending and closes the socket. Safe to call more than once and from any thread.
             */
            public void Close()
            {
                if (Interlocked.Exchange(ref closed, 1) == 1) return;

                outgoing.Writer.TryComplete();

                // Abort instead of a close handshake: the phone treats both the same, and Abort never blocks.
                Socket.Abort();
            }
        }
    }

    /**
     * A connected phone, as shown in the Debug window. Device and Browser are "" until the phone
     * sends its handshake.
     */
    record PhoneInfo(string Id, string Address, string Device, string Browser, DateTime ConnectedAt);

    /**
     * Opcodes of Rift's mobile protocol, which the web interface speaks.
     */
    enum RelayOpcode : long
    {
        // Mobile asks for the public key of the computer with a code.
        Connect = 4,

        // We answer with the public key, or null.
        ConnectPublicKey = 5,

        // Mobile sends a message to Conduit.
        Send = 6,

        // Conduit sends a message to the mobile.
        Receive = 8
    }
}
