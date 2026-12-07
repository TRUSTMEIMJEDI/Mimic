# :electric_plug: Mimic - Conduit

Windows tray application that connects phones on the local network to the League client (LCU). It serves the phone page (the [web](/web) build, embedded in the exe) over HTTPS on port 8443 with a self-signed certificate (`WebServer.cs`), and phones open a [WebSocket](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API) back to it at `/mobile` (`LocalRelay.cs`). That socket speaks the protocol of the original Mimic's internet relay, Rift, so the phone page needed no changes beyond its address. No server outside the local network is involved. A 6 digit access code, made and stored on the PC, identifies the computer. All messages except the initial key exchange are encrypted with a key that only the phone and Conduit know. Conduit detects the League client by querying the list of active processes periodically.

## Development

Conduit targets .NET 10. All you need is the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) (`winget install Microsoft.DotNet.SDK.10`); Visual Studio is optional. It can be edited in Visual Studio, JetBrains Rider or VS Code with the C# Dev Kit extension.

- `dotnet build` builds the app into `bin/Debug/net10.0-windows/win-x64/`.
- `dotnet run` builds and starts it.
- `dotnet publish -c Release` produces a single, self-contained `bin/Release/net10.0-windows/win-x64/publish/Conduit.exe` that runs on any 64-bit Windows 10/11 machine without installing .NET. To get a much smaller exe that instead requires the [.NET 10 Desktop Runtime](https://dotnet.microsoft.com/download/dotnet/10.0) to be installed, use `dotnet publish -c Release -p:SelfContained=false`.

## License

The conduit component of Mimic is released under the [MIT](https://github.com/molenzwiebel/Mimic/blob/master/LICENSE) license. See the index README for more info.
