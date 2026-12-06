import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";

import * as db from "./database.js";

// Create a new express app using CORS and JSON bodies.
const app = express();
app.use(cors());
app.use(express.json());

// GET /. Just return some default text.
app.get("/", (req, res) => {
    res.send("Hai, rifto desu.");
});

// POST /register. Receive a code for the specified public key.
app.post("/register", (req, res) => {
    // Check that they provided a public key.
    if (!req.body || typeof req.body.pubkey !== "string") {
        res.status(400).json({
            ok: false,
            error: "Missing public key."
        });
        return;
    }

    // Generate a new unique code.
    const code = db.generateCode(req.body.pubkey);
    console.log("[+] New Conduit registered. Code: " + code);

    // Sign a JWT and return it.
    res.json({
        ok: true,
        token: jwt.sign({
            code
        }, process.env.RIFT_JWT_SECRET!)
    });
});

// GET /check?token=jY... Checks if a specified JWT is valid.
app.get("/check", (req, res) => {
    const token = req.query.token;
    if (typeof token !== "string") {
        res.status(400).json({
            ok: false,
            error: "Missing a token to check."
        });
        return;
    }

    try {
        const obj = jwt.verify(token, process.env.RIFT_JWT_SECRET!) as { code?: unknown };

        // If the token doesn't contain a code field, return false.
        if (!obj || typeof obj.code !== "string") {
            res.json(false);
            return;
        }

        // Return whether or not the code exists in our database.
        res.json(!!db.lookup(obj.code));
    } catch {
        // The token could not be decoded.
        res.json(false);
    }
});

export default app;
