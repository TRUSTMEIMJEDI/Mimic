using System;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Conduit
{
    /**
     * Class that manages a connection with the LCU. This will automatically connect to the League
     * client once it starts, and exposes a simple API for listening to requests, making requests
     * and lifetime events.
     */
    class LeagueConnection
    {
        // Retry quickly while League isn't running (that check is cheap), back off when League is running
        // but we fail to connect to it (e.g. while it is still booting).
        private static readonly TimeSpan NOT_RUNNING_RETRY_DELAY = TimeSpan.FromSeconds(2);
        private static readonly TimeSpan MIN_FAILED_RETRY_DELAY = TimeSpan.FromSeconds(2);
        private static readonly TimeSpan MAX_FAILED_RETRY_DELAY = TimeSpan.FromSeconds(15);

        // The League client uses a self-signed certificate on localhost.
        private static readonly HttpClient HTTP_CLIENT = new HttpClient(new HttpClientHandler()
        {
            ServerCertificateCustomValidationCallback = (a, b, c, d) => true
        })
        {
            Timeout = TimeSpan.FromSeconds(20)
        };

        private WebSocketConnection socketConnection;
        private volatile string port;
        private volatile AuthenticationHeaderValue authorization;
        private volatile bool connected;
        private volatile bool detected;
        private int connectLoopRunning;

        public event Action OnConnected;
        public event Action OnDisconnected;
        public event Action<OnWebsocketEventArgs> OnWebsocketEvent;

        /**
         * Returns if this connection is currently connected.
         */
        public bool IsConnected => connected;

        /**
         * Whether a League client process was found, even if we could not connect to it (yet).
         */
        public bool IsDetected => connected || detected;

        /**
         * Creates a new LeagueConnection instance. This will immediately start trying
         * to connect to League.
         */
        public LeagueConnection()
        {
            StartConnectLoop();
        }

        /**
         * Clears all listeners for websocket events, to ensure that they can get garbage collected.
         */
        public void ClearAllListeners()
        {
            OnWebsocketEvent = null;
        }

        /**
         * Starts the background loop that keeps trying to connect to League until it succeeds.
         * Does nothing if the loop is already running.
         */
        private void StartConnectLoop()
        {
            if (Interlocked.Exchange(ref connectLoopRunning, 1) == 1) return;

            Task.Run(async () =>
            {
                var failedDelay = MIN_FAILED_RETRY_DELAY;

                try
                {
                    while (!connected)
                    {
                        var result = await TryConnect();
                        detected = result != ConnectResult.NotRunning;
                        if (result == ConnectResult.Connected) break;

                        if (result == ConnectResult.NotRunning)
                        {
                            failedDelay = MIN_FAILED_RETRY_DELAY;
                            await Task.Delay(NOT_RUNNING_RETRY_DELAY);
                        }
                        else
                        {
                            await Task.Delay(failedDelay);
                            failedDelay = TimeSpan.FromMilliseconds(Math.Min(failedDelay.TotalMilliseconds * 1.5, MAX_FAILED_RETRY_DELAY.TotalMilliseconds));
                        }
                    }
                }
                catch (Exception e)
                {
                    DebugLogger.Global.WriteError($"League connect loop crashed: {e}");
                }
                finally
                {
                    Interlocked.Exchange(ref connectLoopRunning, 0);
                }

                // We may have been disconnected again while the loop was finishing up.
                if (!connected) StartConnectLoop();
            });
        }

        /**
         * Tries to connect to a currently running league process.
         */
        private async Task<ConnectResult> TryConnect()
        {
            // Check league status, abort if league is not running.
            var status = LeagueUtils.GetLeagueStatus();
            if (status == null) return ConnectResult.NotRunning;

            var socket = new WebSocketConnection("wss://127.0.0.1:" + status.Value.Port + "/", "wamp");

            try
            {
                socket.SetBasicAuth("riot", status.Value.AuthToken);
                socket.AcceptAnyCertificate();
                socket.OnMessage += HandleMessage;
                socket.OnClose += () => HandleDisconnect(socket);
                await socket.ConnectAsync();

                // Subscribe to Json API events from the LCU.
                socket.Send("[5,\"OnJsonApiEvent\"]");
            }
            catch (Exception e)
            {
                socket.Dispose();
                DebugLogger.Global.WriteError($"Exception occurred trying to connect to League of Legends: {e}");
                return ConnectResult.Failed;
            }

            // Update local state.
            authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + status.Value.AuthToken)));
            port = status.Value.Port;
            socketConnection = socket;
            connected = true;

            // Emit our events.
            try
            {
                OnConnected?.Invoke();
            }
            catch (Exception e)
            {
                DebugLogger.Global.WriteError($"Exception in OnConnected handler: {e}");
            }

            return ConnectResult.Connected;
        }

        /**
         * Called when our websocket connection is closed. Responsible for updating internal state.
         */
        private void HandleDisconnect(WebSocketConnection socket)
        {
            socket.Dispose();

            // Ignore stale sockets.
            if (socketConnection != socket) return;

            // Update internal state.
            connected = false;
            port = null;
            authorization = null;
            socketConnection = null;

            // Notify observers.
            try
            {
                OnDisconnected?.Invoke();
            }
            catch (Exception e)
            {
                DebugLogger.Global.WriteError($"Exception in OnDisconnected handler: {e}");
            }

            StartConnectLoop();
        }

        /**
         * Called when we receive a websocket message. Responsible for invoking event handlers.
         */
        private void HandleMessage(string data)
        {
            // Nobody is listening (no phones connected), don't bother parsing.
            var handlers = OnWebsocketEvent;
            if (handlers == null) return;

            // JsonDocument tokenizes into pooled buffers without building an object graph, which is much
            // cheaper than a full dynamic deserialization for the many events no phone is interested in.
            using (var document = JsonDocument.Parse(data))
            {
                var payload = document.RootElement;

                // Abort if this is not a OnJsonApiEvent.
                if (payload.ValueKind != JsonValueKind.Array || payload.GetArrayLength() != 3) return;
                if (payload[0].ValueKind != JsonValueKind.Number || payload[0].GetInt64() != 8) return;
                if (payload[1].ValueKind != JsonValueKind.String || payload[1].GetString() != "OnJsonApiEvent") return;

                var ev = payload[2];
                if (ev.ValueKind != JsonValueKind.Object) return;
                if (!ev.TryGetProperty("uri", out var uri) || uri.ValueKind != JsonValueKind.String) return;

                var type = ev.TryGetProperty("eventType", out var eventType) && eventType.ValueKind == JsonValueKind.String ? eventType.GetString() : "";
                var hasData = type != "Delete" && ev.TryGetProperty("data", out _);

                // Invoke our listeners. The raw data JSON is only extracted (once) if a listener asks for it.
                // Listeners run synchronously, before the document is disposed.
                handlers(new OnWebsocketEventArgs(uri.GetString(), type, () => hasData ? ev.GetProperty("data").GetRawText() : "null"));
            }
        }

        /**
         * Performs a request with the specified method on the specified URL with the specified body.
         * Throws if we are not connected to League.
         */
        public Task<HttpResponseMessage> Request(string method, string url, string body)
        {
            var currentPort = port;
            var currentAuthorization = authorization;
            if (!connected || currentPort == null || currentAuthorization == null) throw new InvalidOperationException("Not connected to LCU");

            var request = new HttpRequestMessage(new HttpMethod(method), "https://127.0.0.1:" + currentPort + url)
            {
                Content = body == null ? null : new StringContent(body, Encoding.UTF8, "application/json")
            };
            // Set per request instead of on the shared client, which is not safe while requests are in flight.
            request.Headers.Authorization = currentAuthorization;

            return HTTP_CLIENT.SendAsync(request);
        }

        private enum ConnectResult
        {
            Connected,
            NotRunning,
            Failed
        }
    }

    /**
     * Represents an OnJsonApiEvent sent by the websocket API. Only valid while the event is being dispatched.
     */
    public class OnWebsocketEventArgs : EventArgs
    {
        private readonly Lazy<string> dataJson;

        public OnWebsocketEventArgs(string path, string type, Func<string> dataJson)
        {
            Path = path;
            Type = type;
            this.dataJson = new Lazy<string>(dataJson, LazyThreadSafetyMode.None);
        }

        /**
         * The path that was modified.
         */
        public string Path { get; }

        /**
         * The type of the modification (Create/Update/Delete).
         */
        public string Type { get; }

        /**
         * The raw JSON of the payload of the event, or "null" if there is none. Computed once on first
         * access and shared between all listeners.
         */
        public string DataJson => dataJson.Value;
    }
}
