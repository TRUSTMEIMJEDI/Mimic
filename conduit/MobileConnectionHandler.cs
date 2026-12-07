using System;
using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Threading;

namespace Conduit
{
    /**
     * This is the class that handles a direct talk with a mobile client. All messages are tunneled through
     * Rift, but that is transparent to this class. For all purposes, this class acts as if there is a direct
     * encrypted connection with the client (that somehow already knows our public key).
     */
    class MobileConnectionHandler
    {
        public delegate void SendMessageDelegate(string s);

        private LeagueConnection league;

        // Set once the handshake completes. Written by the approval prompt thread, read by the Rift and League threads.
        private volatile AesSession session;

        // Changed by the Rift receive thread while the League event thread matches against it.
        private readonly ConcurrentDictionary<string, Regex> observedPaths = new ConcurrentDictionary<string, Regex>();

        private SendMessageDelegate Send;
        private SendMessageDelegate SendRaw;

        /**
         * The phone's device and browser names from its handshake, or null before it.
         */
        public string Device { get; private set; }
        public string Browser { get; private set; }

        /**
         * Raised (on the relay's receive thread) once Device and Browser are known.
         */
        public event Action Identified;

        /**
         * The phone's device identity from its handshake, or null before it.
         */
        public string Identity { get; private set; }

        // Devices disconnected from the Debug window, with when. Their next handshake is refused once, so the
        // phone stops reconnecting on its own instead of coming straight back. Connecting again by hand works.
        private static readonly ConcurrentDictionary<string, DateTime> kicked = new ConcurrentDictionary<string, DateTime>();
        private static readonly TimeSpan KICK_DURATION = TimeSpan.FromMinutes(5);

        /**
         * Refuses the next automatic reconnect of the device with this identity (within a few minutes).
         */
        public static void Kick(string identity)
        {
            if (identity != null) kicked[identity] = DateTime.UtcNow;
        }

        public MobileConnectionHandler(LeagueConnection league, SendMessageDelegate send)
        {
            this.league = league;
            this.league.OnWebsocketEvent += HandleLeagueEvent;

            this.SendRaw = send;
            this.Send = msg =>
            {
                var current = session;
                if (current == null) return;
                SendRaw("\"" + current.Encrypt(msg) + "\"");
            };
        }

        /**
         * Called by the HubConnectionHandler when the connection with this mobile peer closes.
         */
        public void OnClose()
        {
            this.league.OnWebsocketEvent -= HandleLeagueEvent;
            observedPaths.Clear();

            var current = session;
            session = null;
            current?.Dispose();
        }

        /**
         * Handles a message incoming through rift. First checks its opcode, then possibly decrypts the contents.
         */
        public void HandleMessage(dynamic msg)
        {
            var current = session;
            if (current != null)
            {
                object contents;
                try
                {
                    contents = SimpleJson.DeserializeObject(current.Decrypt((string) msg));
                }
                catch
                {
                    // Ignore message.
                    return;
                }

                // Runs asynchronously. HandleMimicMessage never throws, so nothing is lost by not awaiting it.
                _ = HandleMimicMessage(contents);
                return;
            }
        
            if (!(msg is JsonArray)) return;

            if (msg[0] == (long) MobileOpcode.Secret)
            {
                var info = CryptoHelpers.DecryptRSA((string) msg[1]);

                if (info == null)
                {
                    this.SendRaw("[" + (long) MobileOpcode.SecretResponse + ",false]");
                    return;
                }

                dynamic contents = SimpleJson.DeserializeObject(info);
                if (contents["secret"] == null || contents["identity"] == null || contents["device"] == null || contents["browser"] == null) return;

                Device = (string) contents["device"];
                Browser = (string) contents["browser"];
                Identity = (string) contents["identity"];
                Identified?.Invoke();

                // Disconnected from the Debug window moments ago: refuse once, which makes the phone give up reconnecting.
                if (kicked.TryRemove(Identity, out var kickedAt) && DateTime.UtcNow - kickedAt < KICK_DURATION)
                {
                    this.SendRaw("[" + (long) MobileOpcode.SecretResponse + ",false]");
                    return;
                }

                // If this device is already approved, immediately respond.
                if (Persistence.IsDeviceApproved(contents["identity"]))
                {
                    this.session = new AesSession(Convert.FromBase64String((string)contents["secret"]));
                    this.SendRaw("[" + (long) MobileOpcode.SecretResponse + ",true]");
                }
                else
                {
                    // Note: UI prompt needs to happen on an STA thread.
                    var promptThread = new Thread(() =>
                    {
                        // Else, prompt the user.
                        var window = new DeviceConnectionPrompt((string)contents["device"], (string)contents["browser"], result =>
                        {
                            // If approved, save the device identity and set the key.
                            if (result)
                            {
                                this.session = new AesSession(Convert.FromBase64String((string)contents["secret"]));
                                Persistence.ApproveDevice(contents["identity"]);
                            }

                            // Send the result of the prompt to the device.
                            this.SendRaw("[" + (long)MobileOpcode.SecretResponse + "," + result.ToString().ToLower() + "]");
                        });

                        // Stop this thread's dispatcher once the prompt is gone. Otherwise the thread lives
                        // forever and keeps Conduit running after Quit.
                        window.Closed += (s, e) => window.Dispatcher.InvokeShutdown();

                        window.Show();
                        window.Focus();
                        Dispatcher.Run();
                    });
                    // A prompt still open must not keep Conduit alive either.
                    promptThread.IsBackground = true;
                    promptThread.SetApartmentState(ApartmentState.STA);
                    promptThread.Start();
                }
            }
        }

        /**
         * Handles a message post-decryption, which is the raw message sent by the mobile client.
         * Never throws: a failure is logged and, for requests, reported back to the client.
         */
        private async Task HandleMimicMessage(dynamic msg)
        {
            long requestId = -1;

            try
            {
                if (!(msg is JsonArray)) return;

                if (msg[0] == (long) MobileOpcode.Subscribe)
                {
                    var path = (string) msg[1];
                    observedPaths.TryAdd(path, new Regex(path, RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(100)));
                }
                else if (msg[0] == (long) MobileOpcode.Unsubscribe)
                {
                    observedPaths.TryRemove((string) msg[1], out _);
                }
                else if (msg[0] == (long) MobileOpcode.Request)
                {
                    requestId = (long) msg[1];
                    var path = (string) msg[2];
                    var method = (string) msg[3];
                    var body = (string) msg[4];

                    using (var result = await league.Request(method, path, body))
                    {
                        var contents = await result.Content.ReadAsStringAsync();
                        if (string.IsNullOrEmpty(contents)) contents = "null";

                        Send("[" + (long) MobileOpcode.Response + "," + requestId + "," + (long) result.StatusCode + "," + contents + "]");
                    }
                }
                else if (msg[0] == (long) MobileOpcode.Version)
                {
                    Send("[" + (long) MobileOpcode.VersionResponse + "," + JsonSerializer.Serialize(Program.VERSION) + "," + JsonSerializer.Serialize(Environment.MachineName) + "]");
                }
            }
            catch (Exception e)
            {
                DebugLogger.Global.WriteError($"Error handling mobile message: {e}");

                // Let the client know that its request failed instead of leaving it waiting forever.
                if (requestId != -1)
                {
                    try
                    {
                        Send("[" + (long) MobileOpcode.Response + "," + requestId + ",500," + JsonSerializer.Serialize(e.Message) + "]");
                    }
                    catch (Exception sendError)
                    {
                        DebugLogger.Global.WriteError($"Could not report failed request to mobile client: {sendError}");
                    }
                }
            }
        }

        /**
         * Handles an update coming from the League socket. Must not throw: an exception here would
         * stop the event from reaching the other connected clients.
         */
        private void HandleLeagueEvent(OnWebsocketEventArgs ev)
        {
            try
            {
                if (session == null || !IsObserved(ev.Path)) return;

                var status = ev.Type.Equals("Create") || ev.Type.Equals("Update") ? 200 : 404;
                Send("[" + (long) MobileOpcode.Update + "," + JsonSerializer.Serialize(ev.Path) + "," + status + "," + ev.DataJson + "]");
            }
            catch (Exception e)
            {
                DebugLogger.Global.WriteError($"Error forwarding League event {ev.Path}: {e}");
            }
        }

        /**
         * @returns whether the mobile client subscribed to a pattern matching the specified path
         */
        private bool IsObserved(string path)
        {
            // Enumerating a ConcurrentDictionary directly is lock-free and does not copy (unlike .Values).
            foreach (var entry in observedPaths)
            {
                if (entry.Value.IsMatch(path)) return true;
            }

            return false;
        }
    }

    enum MobileOpcode : long
    {
        // Mobile -> Conduit, sends encrypted shared secret.
        Secret = 1,

        // Conduit <- Mobile, sends result of secret negotiation. If true, rest of communications is encrypted.
        SecretResponse = 2,

        // Mobile -> Conduit, request version
        Version = 3,

        // Conduit <- Mobile, send version
        VersionResponse = 4,

        // Mobile -> Conduit, subscribe to LCU updates that match regex
        Subscribe = 5,

        // Mobile -> Conduit, unsibscribe to LCU updates that match regex
        Unsubscribe = 6,

        // Mobile -> Conduit, make LCU request
        Request = 7,

        // Conduit -> Mobile, response of a previous request message.
        Response = 8,

        // Conduit -> Mobile, when any subscribed endpoint gets an update
        Update = 9
    }
}
 
