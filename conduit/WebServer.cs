using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Security;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Reflection;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Conduit
{
    /**
     * Serves the Mimic web interface (embedded in this exe at build time from web/dist) over HTTPS
     * on the local network, so a phone on the same Wi-Fi can open it without app.mimic.lol. The page
     * then opens a WebSocket to /mobile on the same address, which the LocalRelay handles: nothing
     * goes through a server outside the local network.
     *
     * HTTPS is required: the web interface encrypts its traffic with WebCrypto, which browsers only
     * enable on secure pages. The certificate is self-signed, so the phone shows a warning once.
     */
    static class WebServer
    {
        public const int PORT = 8443;

        private static readonly string CERT_PATH = Path.Combine(Persistence.DATA_DIRECTORY, "web-cert.pfx");
        private static readonly string CERT_HOSTS_PATH = Path.Combine(Persistence.DATA_DIRECTORY, "web-cert-hosts");
        private const string RESOURCE_PREFIX = "web/";
        private const int MAX_HEADER_BYTES = 16 * 1024;
        private static readonly TimeSpan IDLE_TIMEOUT = TimeSpan.FromSeconds(30);

        private static readonly Dictionary<string, string> CONTENT_TYPES = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            [".html"] = "text/html; charset=utf-8",
            [".js"] = "text/javascript; charset=utf-8",
            [".mjs"] = "text/javascript; charset=utf-8",
            [".css"] = "text/css; charset=utf-8",
            [".json"] = "application/json; charset=utf-8",
            [".webmanifest"] = "application/manifest+json",
            [".png"] = "image/png",
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".svg"] = "image/svg+xml",
            [".ico"] = "image/x-icon",
            [".webp"] = "image/webp",
            [".mp3"] = "audio/mpeg",
            [".woff"] = "font/woff",
            [".woff2"] = "font/woff2",
            [".ttf"] = "font/ttf",
            [".otf"] = "font/otf",
            [".txt"] = "text/plain; charset=utf-8"
        };

        // Served path ("assets/index-abc.js") -> file contents. Filled once at startup.
        private static readonly Dictionary<string, byte[]> files = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        private static X509Certificate2 certificate;
        private static TcpListener listener;
        private static LocalRelay relay;

        // Phones ping-pong over the relay socket so a dropped Wi-Fi connection is noticed.
        private static readonly TimeSpan WEBSOCKET_KEEP_ALIVE = TimeSpan.FromSeconds(10);
        private static readonly TimeSpan WEBSOCKET_KEEP_ALIVE_TIMEOUT = TimeSpan.FromSeconds(20);

        /**
         * The address the phone should open, e.g. "https://192.168.0.59:8443/", or null if the
         * server is not running (no embedded web interface, no network, or the port is taken).
         */
        public static string Url { get; private set; }

        /**
         * Why the server is not running, when Url is null. Shown in the Debug window.
         */
        public static string Error { get; private set; }

        /**
         * This PC's local network addresses found at start, best first (Url uses the first one).
         */
        public static IReadOnlyList<string> Addresses { get; private set; } = new List<string>();

        /**
         * Starts serving. Never throws: on failure it logs and leaves Url null, so callers fall back
         * to the hosted web interface.
         */
        public static void Start(LocalRelay localRelay)
        {
            relay = localRelay;

            try
            {
                LoadFiles();
                if (!files.ContainsKey("index.html"))
                {
                    DebugLogger.Global.WriteWarning("WebServer: no web interface embedded in this build, not serving it.");
                    Error = "This build has no web interface embedded.";
                    return;
                }

                var addresses = GetLocalAddresses();
                Addresses = addresses;
                if (addresses.Count == 0)
                {
                    DebugLogger.Global.WriteWarning("WebServer: no local network address found, not serving the web interface.");
                    Error = "This PC has no local network address. Connect it to your Wi-Fi or network and restart Mimic.";
                    return;
                }

                certificate = LoadOrCreateCertificate(addresses);

                listener = new TcpListener(IPAddress.Any, PORT);
                listener.Start();

                Url = "https://" + addresses[0] + ":" + PORT + "/";
                DebugLogger.Global.WriteMessage("WebServer: serving the web interface at " + Url);

                _ = AcceptLoop();
            }
            catch (Exception ex)
            {
                DebugLogger.Global.WriteError("WebServer: failed to start: " + ex);
                Error = ex is SocketException socketError && socketError.SocketErrorCode == SocketError.AddressAlreadyInUse
                    ? "Port " + PORT + " is used by another program."
                    : ex.Message;
                Url = null;
            }
        }

        /**
         * Reads every embedded "web/..." resource into memory. The whole build is a few MB.
         */
        private static void LoadFiles()
        {
            var assembly = Assembly.GetExecutingAssembly();
            foreach (var name in assembly.GetManifestResourceNames())
            {
                if (!name.StartsWith(RESOURCE_PREFIX, StringComparison.Ordinal)) continue;

                using (var stream = assembly.GetManifestResourceStream(name))
                using (var memory = new MemoryStream())
                {
                    stream.CopyTo(memory);
                    files[name.Substring(RESOURCE_PREFIX.Length).Replace('\\', '/')] = memory.ToArray();
                }
            }
        }

        /**
         * The IPv4 addresses of this PC on its local networks. Adapters with a default gateway
         * (the real Wi-Fi/Ethernet connection) come first, before virtual ones (Hyper-V, VPNs, ...).
         */
        private static List<string> GetLocalAddresses()
        {
            return NetworkInterface.GetAllNetworkInterfaces()
                .Where(nic => nic.OperationalStatus == OperationalStatus.Up
                              && nic.NetworkInterfaceType != NetworkInterfaceType.Loopback
                              && nic.NetworkInterfaceType != NetworkInterfaceType.Tunnel)
                .Select(nic => nic.GetIPProperties())
                .OrderByDescending(props => props.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork
                                                                            && !g.Address.Equals(IPAddress.Any)))
                .SelectMany(props => props.UnicastAddresses)
                .Where(a => a.Address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(a.Address))
                .Select(a => a.Address.ToString())
                .Where(a => !a.StartsWith("169.254.", StringComparison.Ordinal)) // No DHCP lease, unreachable.
                .Distinct()
                .ToList();
        }

        /**
         * Loads the stored self-signed certificate, or makes a new one if there is none, it is about
         * to expire, or it was made for other addresses (the PC got a new IP). Keeping it means the
         * phone only has to accept the warning again when the address changes.
         */
        private static X509Certificate2 LoadOrCreateCertificate(List<string> addresses)
        {
            var hosts = string.Join(",", addresses.Concat(new[] { "localhost", Environment.MachineName }));

            try
            {
                if (File.Exists(CERT_PATH) && File.Exists(CERT_HOSTS_PATH) && File.ReadAllText(CERT_HOSTS_PATH) == hosts)
                {
                    var stored = X509CertificateLoader.LoadPkcs12FromFile(CERT_PATH, null);
                    if (stored.NotAfter > DateTime.Now.AddDays(30)) return stored;
                }
            }
            catch (Exception ex)
            {
                DebugLogger.Global.WriteWarning("WebServer: stored certificate unusable, making a new one: " + ex.Message);
            }

            using (var rsa = RSA.Create(2048))
            {
                var request = new CertificateRequest("CN=Mimic Conduit", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);

                var names = new SubjectAlternativeNameBuilder();
                foreach (var address in addresses) names.AddIpAddress(IPAddress.Parse(address));
                names.AddIpAddress(IPAddress.Loopback);
                names.AddDnsName("localhost");
                names.AddDnsName(Environment.MachineName);
                request.CertificateExtensions.Add(names.Build());
                request.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, false));
                request.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature | X509KeyUsageFlags.KeyEncipherment, false));
                request.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(new OidCollection { new Oid("1.3.6.1.5.5.7.3.1") }, false));

                using (var created = request.CreateSelfSigned(DateTimeOffset.Now.AddDays(-1), DateTimeOffset.Now.AddYears(2)))
                {
                    // Round-trip through PFX: on Windows, SslStream cannot use the ephemeral key of a freshly made certificate.
                    var pfx = created.Export(X509ContentType.Pfx);
                    File.WriteAllBytes(CERT_PATH, pfx);
                    File.WriteAllText(CERT_HOSTS_PATH, hosts);
                    return X509CertificateLoader.LoadPkcs12(pfx, null);
                }
            }
        }

        private static async Task AcceptLoop()
        {
            while (true)
            {
                TcpClient client;
                try
                {
                    client = await listener.AcceptTcpClientAsync();
                }
                catch (Exception ex)
                {
                    DebugLogger.Global.WriteError("WebServer: accept failed, no longer serving: " + ex.Message);
                    return;
                }

                _ = HandleClient(client);
            }
        }

        /**
         * Serves one connection: a TLS handshake, then GET requests until the browser goes quiet.
         */
        private static async Task HandleClient(TcpClient client)
        {
            using (client)
            {
                try
                {
                    client.NoDelay = true;
                    var remoteAddress = (client.Client.RemoteEndPoint as IPEndPoint)?.Address.ToString() ?? "unknown";
                    using (var ssl = new SslStream(client.GetStream(), false))
                    {
                        using (var handshakeTimeout = new CancellationTokenSource(IDLE_TIMEOUT))
                        {
                            await ssl.AuthenticateAsServerAsync(new SslServerAuthenticationOptions
                            {
                                ServerCertificate = certificate,
                                ClientCertificateRequired = false
                            }, handshakeTimeout.Token);
                        }

                        var buffer = new byte[MAX_HEADER_BYTES];
                        var buffered = 0;

                        while (true)
                        {
                            // Read until the end of the request headers.
                            int headerEnd;
                            while ((headerEnd = IndexOfHeaderEnd(buffer, buffered)) == -1)
                            {
                                if (buffered == buffer.Length) return; // Headers too large.

                                int read;
                                using (var idle = new CancellationTokenSource(IDLE_TIMEOUT))
                                {
                                    read = await ssl.ReadAsync(buffer.AsMemory(buffered), idle.Token);
                                }
                                if (read == 0) return;
                                buffered += read;
                            }

                            var head = Encoding.ASCII.GetString(buffer, 0, headerEnd);

                            // Keep any bytes of a following (pipelined) request. We only serve GET/HEAD, so there is no body.
                            var consumed = headerEnd + 4;
                            Buffer.BlockCopy(buffer, consumed, buffer, 0, buffered - consumed);
                            buffered -= consumed;

                            var keepAlive = await Respond(ssl, head, remoteAddress);
                            if (!keepAlive) return;
                        }
                    }
                }
                catch (OperationCanceledException)
                {
                    // Idle connection, close it.
                }
                catch (Exception ex) when (ex is IOException || ex is SocketException || ex is AuthenticationException)
                {
                    // The phone rejected our certificate, went away, or spoke garbage. Nothing to do.
                }
                catch (Exception ex)
                {
                    DebugLogger.Global.WriteError("WebServer: error serving a request: " + ex);
                }
            }
        }

        private static int IndexOfHeaderEnd(byte[] buffer, int length)
        {
            for (var i = 0; i + 3 < length; i++)
            {
                if (buffer[i] == '\r' && buffer[i + 1] == '\n' && buffer[i + 2] == '\r' && buffer[i + 3] == '\n') return i;
            }
            return -1;
        }

        /**
         * Writes the response to one request. Returns whether the connection may be reused.
         */
        private static async Task<bool> Respond(Stream stream, string head, string remoteAddress)
        {
            var lines = head.Split(new[] { "\r\n" }, StringSplitOptions.None);
            var parts = lines[0].Split(' ');
            if (parts.Length != 3)
            {
                await Write(stream, 400, "Bad Request", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("Bad request"), null, false, false);
                return false;
            }

            var method = parts[0];
            var keepAlive = parts[2] == "HTTP/1.1"
                            && !lines.Any(l => l.StartsWith("Connection:", StringComparison.OrdinalIgnoreCase)
                                               && l.IndexOf("close", StringComparison.OrdinalIgnoreCase) >= 0);

            if (method != "GET" && method != "HEAD")
            {
                await Write(stream, 405, "Method Not Allowed", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("Method not allowed"), null, false, false);
                return false;
            }

            var path = parts[1];
            var query = path.IndexOf('?');
            if (query != -1) path = path.Substring(0, query);
            path = Uri.UnescapeDataString(path).TrimStart('/');

            if (path == "mobile" && method == "GET")
            {
                await AcceptWebSocket(stream, lines, remoteAddress);
                return false;
            }

            if (path == "") path = "index.html";

            // Unknown paths without a file extension are app routes (e.g. the /123456 code links): serve the app.
            if (!files.ContainsKey(path) && Path.GetExtension(path) == "") path = "index.html";

            if (!files.TryGetValue(path, out var body))
            {
                await Write(stream, 404, "Not Found", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("Not found"), null, method == "HEAD", keepAlive);
                return keepAlive;
            }

            // Vite puts a content hash in every file name under assets/, so those never change.
            var cacheControl = path.StartsWith("assets/", StringComparison.Ordinal) ? "public, max-age=31536000, immutable" : "no-cache";
            var contentType = CONTENT_TYPES.TryGetValue(Path.GetExtension(path), out var type) ? type : "application/octet-stream";

            await Write(stream, 200, "OK", contentType, body, cacheControl, method == "HEAD", keepAlive);
            return keepAlive;
        }

        /**
         * Completes the WebSocket handshake for /mobile and hands the socket to the relay. Returns when
         * the phone disconnects.
         */
        private static async Task AcceptWebSocket(Stream stream, string[] lines, string remoteAddress)
        {
            var upgrade = Header(lines, "Upgrade");
            var key = Header(lines, "Sec-WebSocket-Key");
            if (upgrade == null || !upgrade.Equals("websocket", StringComparison.OrdinalIgnoreCase) || string.IsNullOrEmpty(key))
            {
                await Write(stream, 426, "Upgrade Required", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("Expected a WebSocket"), null, false, false);
                return;
            }

            // Only the page we serve may open the relay, not some other website the phone visits.
            var origin = Header(lines, "Origin");
            var host = Header(lines, "Host");
            if (origin != null && (host == null || !Uri.TryCreate(origin, UriKind.Absolute, out var originUri) || !originUri.Authority.Equals(host, StringComparison.OrdinalIgnoreCase)))
            {
                await Write(stream, 403, "Forbidden", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("Forbidden"), null, false, false);
                return;
            }

            var accept = Convert.ToBase64String(SHA1.HashData(Encoding.ASCII.GetBytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
            await stream.WriteAsync(Encoding.ASCII.GetBytes(
                "HTTP/1.1 101 Switching Protocols\r\n"
                + "Upgrade: websocket\r\n"
                + "Connection: Upgrade\r\n"
                + "Sec-WebSocket-Accept: " + accept + "\r\n\r\n"));
            await stream.FlushAsync();

            using (var socket = WebSocket.CreateFromStream(stream, new WebSocketCreationOptions
            {
                IsServer = true,
                KeepAliveInterval = WEBSOCKET_KEEP_ALIVE,
                KeepAliveTimeout = WEBSOCKET_KEEP_ALIVE_TIMEOUT
            }))
            {
                await relay.RunAsync(socket, remoteAddress);
            }
        }

        /**
         * The value of the named request header, or null.
         */
        private static string Header(string[] lines, string name)
        {
            foreach (var line in lines.Skip(1))
            {
                var colon = line.IndexOf(':');
                if (colon > 0 && line.Substring(0, colon).Trim().Equals(name, StringComparison.OrdinalIgnoreCase)) return line.Substring(colon + 1).Trim();
            }
            return null;
        }

        private static async Task Write(Stream stream, int status, string reason, string contentType, byte[] body, string cacheControl, bool headOnly, bool keepAlive)
        {
            var headers = new StringBuilder()
                .Append("HTTP/1.1 ").Append(status).Append(' ').Append(reason).Append("\r\n")
                .Append("Content-Type: ").Append(contentType).Append("\r\n")
                .Append("Content-Length: ").Append(body.Length).Append("\r\n")
                .Append("X-Content-Type-Options: nosniff\r\n")
                .Append("Connection: ").Append(keepAlive ? "keep-alive" : "close").Append("\r\n");
            if (cacheControl != null) headers.Append("Cache-Control: ").Append(cacheControl).Append("\r\n");
            headers.Append("\r\n");

            await stream.WriteAsync(Encoding.ASCII.GetBytes(headers.ToString()));
            if (!headOnly) await stream.WriteAsync(body);
            await stream.FlushAsync();
        }
    }
}
