using System;
using System.IO;
using System.Net;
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
     * - If the outgoing queue overflows (the peer stopped reading), the connection is closed so that
     *   it gets re-established cleanly instead of buffering without bound or silently dropping messages.
     */
    class WebSocketConnection : IDisposable
    {
        private const int MAX_QUEUED_MESSAGES = 4096;

        private readonly ClientWebSocket socket = new ClientWebSocket();
        private readonly Uri uri;
        private readonly CancellationTokenSource cancellation = new CancellationTokenSource();
        private readonly Channel<string> outgoing = Channel.CreateBounded<string>(new BoundedChannelOptions(MAX_QUEUED_MESSAGES)
        {
            SingleReader = true,
            FullMode = BoundedChannelFullMode.Wait // makes TryWrite return false when full
        });
        private int closeRaised;
        private int closeRequested;

        public event Action<string> OnMessage;
        public event Action OnClose;

        /**
         * Creates a new connection. If keepAliveTimeout is given, the connection sends a ping every
         * keepAliveTimeout and is aborted if the peer does not answer in time, so that silently dropped
         * connections (sleep, Wi-Fi changes) are noticed. Only use it for peers that answer pings.
         */
        public WebSocketConnection(string url, string subProtocol = null, TimeSpan? keepAliveTimeout = null)
        {
            uri = new Uri(url);
            if (subProtocol != null) socket.Options.AddSubProtocol(subProtocol);

            if (keepAliveTimeout != null)
            {
                socket.Options.KeepAliveInterval = keepAliveTimeout.Value;
                socket.Options.KeepAliveTimeout = keepAliveTimeout.Value;
            }

            // Lets callers see the HTTP status of a rejected handshake (e.g. 401 for an invalid token).
            socket.Options.CollectHttpResponseDetails = true;
        }

        /**
         * The HTTP status code of the opening handshake. Useful to inspect why ConnectAsync failed.
         */
        public HttpStatusCode HandshakeStatusCode => socket.HttpStatusCode;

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
            ConnectAsync().GetAwaiter().GetResult();
        }

        /**
         * Opens the connection. Completes once it is open, and throws if it could not be opened.
         */
        public async Task ConnectAsync()
        {
            using (var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellation.Token))
            {
                timeout.CancelAfter(TimeSpan.FromSeconds(15));
                await socket.ConnectAsync(uri, timeout.Token);
            }

            _ = Task.Run(ReceiveLoop);
            _ = Task.Run(SendLoop);
        }

        /**
         * Queues the specified text message to be sent.
         */
        public void Send(string message)
        {
            if (outgoing.Writer.TryWrite(message)) return;

            // Either we are closing (ignore), or the queue is full because the peer is not keeping up.
            if (socket.State == WebSocketState.Open && Interlocked.Exchange(ref closeRequested, 1) == 0)
            {
                DebugLogger.Global.WriteWarning($"Outgoing queue to {uri.Host} is full, closing the connection.");
                Task.Run(Close);
            }
        }

        /**
         * Releases the underlying socket without raising OnClose. Safe to call more than once.
         */
        public void Dispose()
        {
            outgoing.Writer.TryComplete();

            try
            {
                cancellation.Cancel();
            }
            catch (ObjectDisposedException)
            {
                // Already disposed.
            }

            socket.Dispose();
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
