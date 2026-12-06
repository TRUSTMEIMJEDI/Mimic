using System;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;

namespace Conduit
{
    /**
     * Small text-only WebSocket client built on the WebSocket support that ships with .NET. Mirrors the
     * synchronous Connect/Send/Close + event style that the rest of Conduit was written against.
     *
     * - Connect() blocks until the connection is open and throws if it can't be established.
     * - Send() never blocks; messages are queued and sent in order by a single background loop.
     * - OnMessage is raised for every text message, one at a time and in order, on a background thread.
     * - OnClose is raised exactly once when an opened connection ends, for whatever reason.
     */
    class WebSocketConnection
    {
        private readonly ClientWebSocket socket = new ClientWebSocket();
        private readonly Uri uri;
        private readonly CancellationTokenSource cancellation = new CancellationTokenSource();
        private readonly Channel<string> outgoing = Channel.CreateUnbounded<string>(new UnboundedChannelOptions { SingleReader = true });
        private int closeRaised;

        public event Action<string> OnMessage;
        public event Action OnClose;

        public WebSocketConnection(string url, string subProtocol = null)
        {
            uri = new Uri(url);
            if (subProtocol != null) socket.Options.AddSubProtocol(subProtocol);
        }

        /**
         * Whether the connection is currently open.
         */
        public bool IsOpen => socket.State == WebSocketState.Open;

        /**
         * Sends HTTP basic authentication with the opening handshake.
         */
        public void SetBasicAuth(string username, string password)
        {
            var credentials = Convert.ToBase64String(Encoding.ASCII.GetBytes(username + ":" + password));
            socket.Options.SetRequestHeader("Authorization", "Basic " + credentials);
        }

        /**
         * Accepts any server certificate. Only meant for the League client, which uses a self-signed certificate on localhost.
         */
        public void AcceptAnyCertificate()
        {
            socket.Options.RemoteCertificateValidationCallback = (sender, certificate, chain, errors) => true;
        }

        /**
         * Opens the connection. Blocks until it is open, and throws if it could not be opened.
         */
        public void Connect()
        {
            using (var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellation.Token))
            {
                timeout.CancelAfter(TimeSpan.FromSeconds(15));
                socket.ConnectAsync(uri, timeout.Token).GetAwaiter().GetResult();
            }

            Task.Run(ReceiveLoop);
            Task.Run(SendLoop);
        }

        /**
         * Queues the specified text message to be sent.
         */
        public void Send(string message)
        {
            outgoing.Writer.TryWrite(message);
        }

        /**
         * Closes the connection. Raises OnClose if the connection was open.
         */
        public void Close()
        {
            outgoing.Writer.TryComplete();

            if (socket.State == WebSocketState.Open)
            {
                try
                {
                    using (var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(2)))
                    {
                        socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "", timeout.Token).GetAwaiter().GetResult();
                    }
                }
                catch
                {
                    // We're closing anyway.
                }
            }

            cancellation.Cancel();
            RaiseClose();
        }

        private async Task ReceiveLoop()
        {
            var buffer = new byte[16 * 1024];

            try
            {
                using (var message = new MemoryStream())
                {
                    while (socket.State == WebSocketState.Open)
                    {
                        var result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), cancellation.Token);
                        if (result.MessageType == WebSocketMessageType.Close) break;

                        message.Write(buffer, 0, result.Count);
                        if (!result.EndOfMessage) continue;

                        if (result.MessageType == WebSocketMessageType.Text)
                        {
                            var text = Encoding.UTF8.GetString(message.GetBuffer(), 0, (int) message.Length);

                            try
                            {
                                OnMessage?.Invoke(text);
                            }
                            catch (Exception e)
                            {
                                DebugLogger.Global.WriteError($"Error handling websocket message from {uri.Host}: {e}");
                            }
                        }

                        message.SetLength(0);
                    }
                }
            }
            catch (Exception e) when (!(e is OperationCanceledException))
            {
                DebugLogger.Global.WriteWarning($"Websocket connection to {uri.Host} failed: {e.Message}");
            }
            catch (OperationCanceledException)
            {
                // We closed the connection ourselves.
            }

            outgoing.Writer.TryComplete();
            RaiseClose();
        }

        private async Task SendLoop()
        {
            try
            {
                await foreach (var message in outgoing.Reader.ReadAllAsync(cancellation.Token))
                {
                    if (socket.State != WebSocketState.Open) break;

                    var bytes = Encoding.UTF8.GetBytes(message);
                    await socket.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, cancellation.Token);
                }
            }
            catch (OperationCanceledException)
            {
                // We closed the connection ourselves.
            }
            catch (Exception e)
            {
                // The receive loop notices the broken connection and raises OnClose.
                DebugLogger.Global.WriteWarning($"Failed to send websocket message to {uri.Host}: {e.Message}");
            }
        }

        private void RaiseClose()
        {
            if (Interlocked.Exchange(ref closeRaised, 1) != 0) return;
            OnClose?.Invoke();
        }
    }
}
