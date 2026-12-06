# :electric_plug: Mimic - Conduit

Client-side C# Windows application that handles the connection between the LCU and the mobile website by acting as a "passthrough" for messages. It uses [WebSockets](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API) to communicate with a central hub server that is responsible for tunneling connections to the phones. A locally stored signed JWT is used to identify the computer through its 6 digit identifier. All messages except for the discovery/registration messages are encrypted with a key that only the mobile connection and Conduit knows, for extra security. Conduit detects the League client by querying the list of active processes periodically.

## Development

Conduit targets .NET 10. All you need is the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) (`winget install Microsoft.DotNet.SDK.10`); Visual Studio is optional. It can be edited in Visual Studio, JetBrains Rider or VS Code with the C# Dev Kit extension.

- `dotnet build` builds the app into `bin/Debug/net10.0-windows/win-x64/`.
- `dotnet run` builds and starts it.
- `dotnet publish -c Release` produces a single, self-contained `bin/Release/net10.0-windows/win-x64/publish/Conduit.exe` that runs on any 64-bit Windows 10/11 machine without installing .NET. To get a much smaller exe that instead requires the [.NET 10 Desktop Runtime](https://dotnet.microsoft.com/download/dotnet/10.0) to be installed, use `dotnet publish -c Release -p:SelfContained=false`.

## License

The conduit component of Mimic is released under the [MIT](https://github.com/molenzwiebel/Mimic/blob/master/LICENSE) license. See the index README for more info.
