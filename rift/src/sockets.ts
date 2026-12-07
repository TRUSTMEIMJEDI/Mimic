import { WebSocketServer, WebSocket, type RawData, type VerifyClientCallbackAsync } from "ws";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import type { Duplex } from "node:stream";
import type { IncomingMessage } from "node:http";
import * as db from "./database.js";
import { RiftOpcode } from "./types.js";

/**
 * Represents a single mobile connection to a specific Conduit instance. The
 * UUID identifies the request within Conduit so it can differentiate between
 * different clients connected at the same time.
 */
interface MobileConnection {
    uuid: string;
    socket: WebSocket;
}

/**
 * Wrapper class that manages the two websocket servers for mobile and conduit clients.
 */
export default class WebSocketManager {
    private mobileServer: WebSocketServer;
    private conduitServer: WebSocketServer;

    private conduitConnections = new Map<string, WebSocket>();
    private conduitToMobileMap = new Map<WebSocket, MobileConnection[]>();
    private mobileToConduitMap = new Map<WebSocket, MobileConnection>();

    // Sockets that answered the last ping (or connected since). See the heartbeat in the constructor.
    private aliveSockets = new WeakSet<WebSocket>();

    constructor() {
        this.mobileServer = new WebSocketServer({ noServer: true });
        this.mobileServer.on("connection", this.handleMobileConnection);

        this.conduitServer = new WebSocketServer({
            noServer: true,
            verifyClient: this.verifyConduitClient
        });
        this.conduitServer.on("connection", this.handleConduitConnection);

        // Every 10 seconds, ping our connected clients to stay connected. A client that did not
        // answer the previous ping with a pong is considered dead (e.g. a half-open TCP connection
        // after a phone lost signal) and is terminated, which runs the normal close cleanup.
        setInterval(() => {
            for (const server of [this.mobileServer, this.conduitServer]) {
                server.clients.forEach(c => {
                    if (!this.aliveSockets.has(c)) {
                        c.terminate();
                        return;
                    }

                    this.aliveSockets.delete(c);
                    if (c.readyState === WebSocket.OPEN) c.ping();
                });
            }
        }, 10000);
    }

    /**
     * Sets up liveness tracking and error handling shared by mobile and conduit sockets.
     * Without an "error" listener, `ws` errors (invalid frames, bad UTF-8, oversized payloads)
     * would be thrown and take the whole relay down.
     */
    private trackSocket(ws: WebSocket, kind: string) {
        this.aliveSockets.add(ws);
        ws.on("pong", () => this.aliveSockets.add(ws));
        ws.on("error", e => {
            console.log("[-] Error on " + kind + " socket: " + errorMessage(e));
            ws.terminate();
        });
    }

    /**
     * Handles a on("upgrade") from a HTTP(s) server to select which websocket
     * server should handle the specified request. If an invalid path is given,
     * the socket is just terminated.
     */
    public handleUpgradeRequest = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
        if (!request.url) return socket.destroy();
        const pathname = new URL(request.url, "http://localhost").pathname;

        if (pathname === "/conduit") {
            this.conduitServer.handleUpgrade(request, socket, head, ws => {
                this.conduitServer.emit("connection", ws, request);
            });
        } else if (pathname === "/mobile") {
            this.mobileServer.handleUpgrade(request, socket, head, ws => {
                this.mobileServer.emit("connection", ws, request);
            });
        } else {
            console.log("[-] Received upgrade request for invalid URL: " + request.url);
            socket.destroy();
        }
    };

    /**
     * Ensures that a Conduit client connecting to us has a valid JWT
     * and a proper public key. Closes the connection if the request is invalid.
     */
    private verifyConduitClient: VerifyClientCallbackAsync<IncomingMessage> = (info, cb) => {
        try {
            // We only care about the query params, so any base URL works here.
            const url = new URL(info.req.url!, "http://localhost");

            // Load token and pubkey from header (legacy) or URL query.
            // If a token or pubkey is missing, abort.
            const token = headerValue(info.req.headers.token) || url.searchParams.get("token");
            const pubkey = headerValue(info.req.headers["public-key"]) || url.searchParams.get("publicKey");
            if (!token || !pubkey) return cb(false, 401, "Unauthorized");

            // Verify given JWT token.
            const decoded = jwt.verify(token, process.env.RIFT_JWT_SECRET!) as { code?: unknown };
            if (typeof decoded.code !== "string") return cb(false, 401, "Unauthorized");

            const isValidCode = db.potentiallyUpdate(decoded.code, pubkey);
            if (!isValidCode) return cb(false, 401, "Unauthorized");

            // Everything is good, allow the connection.
            info.req.code = decoded.code;
            cb(true);
        } catch (e) {
            console.log("[-] Disconnected Conduit due to failed handshake: " + e);

            // An invalid/expired token means Conduit has to register again, which it detects via the 401.
            if (e instanceof jwt.JsonWebTokenError) return cb(false, 401, "Unauthorized");
            cb(false, 400, "Invalid Request");
        }
    };

    /**
     * Handles a new incoming connection to the conduit endpoint. Checks that the
     * connection is not a dupe and registers it locally. This is only called after JWT
     * validation, so we know that the code is good.
     */
    private handleConduitConnection = (ws: WebSocket, request: IncomingMessage) => {
        const code = request.code;
        if (!code) return;
        console.log("[+] Got a new Conduit connection from " + code);
        this.trackSocket(ws, "conduit");

        // If there was a previous connection, close it.
        this.conduitConnections.get(code)?.close();

        this.conduitConnections.set(code, ws);
        this.conduitToMobileMap.set(ws, []);

        ws.on("close", () => {
            // Close all mobile sockets connected to this conduit client.
            for (const { socket } of this.conduitToMobileMap.get(ws) ?? []) {
                socket.close();
            }

            console.log("[+] Conduit host " + code + " disconnected.");

            // Only forget the code if a newer connection didn't already replace us.
            if (this.conduitConnections.get(code) === ws) this.conduitConnections.delete(code);
            this.conduitToMobileMap.delete(ws);
        });

        ws.on("message", this.handleConduitMessage(ws));
    };

    /**
     * Handles a websocket message sent by a Conduit instance to Rift.
     */
    private handleConduitMessage = (ws: WebSocket) => (data: RawData) => {
        try {
            const [op, ...args] = JSON.parse(data.toString());

            if (op === RiftOpcode.REPLY) {
                const [peer, message] = args;
                const entry = this.conduitToMobileMap.get(ws)?.find(x => x.uuid === peer);

                // Conduit may be lagging behind and still trying to reply to an already disconnected
                // peer. Don't be too harsh and just ignore the message instead of immediately disconnecting.
                if (!entry) return;

                entry.socket.send(JSON.stringify([RiftOpcode.RECEIVE, message]));
            } else {
                // Just disconnect them.
                throw new Error("Conduit sent invalid opcode.");
            }
        } catch (e) {
            console.log("[-] Error handling conduit message: " + errorMessage(e));
            console.log(e);
            ws.close();
        }
    };

    /**
     * Handles a new incoming connection to the mobile endpoint. Only really hooks up
     * event handlers.
     */
    private handleMobileConnection = (ws: WebSocket) => {
        console.log("[+] Got a new mobile connection.");
        this.trackSocket(ws, "mobile");

        // If we were connected to a conduit instance, send it a message that we closed.
        ws.on("close", () => {
            const connection = this.mobileToConduitMap.get(ws);
            if (!connection) return;

            const { uuid, socket } = connection;
            this.mobileToConduitMap.delete(ws);

            const conduitPeers = this.conduitToMobileMap.get(socket);
            const index = conduitPeers ? conduitPeers.findIndex(x => x.uuid === uuid) : -1;
            if (conduitPeers && index !== -1) {
                conduitPeers.splice(index, 1);
            }

            if (socket.readyState === WebSocket.OPEN) {
                console.log("[+] Peer connected as " + uuid + " closed.");
                socket.send(JSON.stringify([RiftOpcode.CLOSE, uuid]));
            }
        });

        ws.on("message", this.handleMobileMessage(ws));
    };

    /**
     * Handles a message sent by a mobile peer to Rift.
     */
    private handleMobileMessage = (ws: WebSocket) => (data: RawData) => {
        try {
            const [op, ...args] = JSON.parse(data.toString());

            if (op === RiftOpcode.CONNECT) {
                // If this client is trying to connect while already connected, close.
                if (this.mobileToConduitMap.has(ws)) return ws.close();

                const [code] = args;
                const done = (result: string | null) => ws.send(JSON.stringify([RiftOpcode.CONNECT_PUBKEY, result]));

                // Look up public key, send null if it doesn't exist.
                const pubkey = typeof code === "string" ? db.lookup(code) : null;
                if (!pubkey) return done(null);

                // Look up the conduit connection, send null if conduit is not connected.
                const conduit = this.conduitConnections.get(code);
                if (!conduit) return done(null);

                // Generate a random connection ID.
                const connectionID = randomUUID();

                let conns = this.conduitToMobileMap.get(conduit);
                if (!conns) this.conduitToMobileMap.set(conduit, conns = []);

                conns.push({ socket: ws, uuid: connectionID });
                this.mobileToConduitMap.set(ws, { socket: conduit, uuid: connectionID });
                console.log("[+] Peer connected to " + code + " as " + connectionID);

                // Send the public key to client, inform conduit of new connection.
                conduit.send(JSON.stringify([RiftOpcode.OPEN, connectionID]));
                return done(pubkey.public_key);
            } else if (op === RiftOpcode.SEND) {
                // Abort if not connected.
                const peerDetails = this.mobileToConduitMap.get(ws);
                if (!peerDetails) return ws.close();

                peerDetails.socket.send(JSON.stringify([RiftOpcode.MSG, peerDetails.uuid, args[0]]));
            } else {
                // Just disconnect them.
                throw new Error("Mobile sent invalid opcode.");
            }
        } catch (e) {
            console.log("[-] Error handling mobile message: " + errorMessage(e));
            console.log(e);
            ws.close();
        }
    };
}

function headerValue(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value;
}

function errorMessage(e: unknown): string {
    return e instanceof Error ? e.message : String(e);
}

declare module "node:http" {
    interface IncomingMessage {
        code?: string;
    }
}
