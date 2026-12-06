import { DatabaseSync } from "node:sqlite";

let database: DatabaseSync | undefined;

interface ConduitInstance {
    code: string;
    public_key: string;
}

/**
 * Creates or loads the sqlite database.
 */
export function create() {
    database = new DatabaseSync("database.db");

    database.exec(`
        CREATE TABLE IF NOT EXISTS \`conduit_instances\` (
            \`code\`	    TEXT,
            \`public_key\`	TEXT,
            PRIMARY KEY(\`code\`)
        );
    `);
}

function db(): DatabaseSync {
    if (!database) throw new Error("Database not loaded yet.");
    return database;
}

/**
 * @returns whether an entry with the specified code exists
 */
function codeExists(code: string): boolean {
    const row = db().prepare(`SELECT COUNT(*) as count FROM conduit_instances WHERE code = ?`).get(code) as { count: number };
    return row.count > 0;
}

/**
 * Generates a new unique code for the specified public key and returns that key.
 * Either inserts the public key in the database, or returns the existing code
 * if it already existed.
 */
export function generateCode(pubkey: string): string {
    const existing = db().prepare(`SELECT * FROM conduit_instances WHERE public_key = ? LIMIT 1`).get(pubkey) as ConduitInstance | undefined;
    if (existing) return existing.code;

    let code: string;
    do {
        // Generate a random 6 digit number as code, until we find one that isn't taken.
        code = (Math.floor(Math.random() * 900000) + 100000).toString();
    } while (codeExists(code));

    db().prepare(`INSERT INTO conduit_instances VALUES (?, ?)`).run(code, pubkey);
    return code;
}

/**
 * Looks up the public key belonging to the specified code. Returns either the
 * key, or null if not found.
 */
export function lookup(code: string): ConduitInstance | null {
    const entry = db().prepare(`SELECT * FROM conduit_instances WHERE code = ? LIMIT 1`).get(code) as ConduitInstance | undefined;
    return entry || null;
}

/**
 * Checks if the specified code is still a valid entry. If yes, updates the pubkey for
 * said code and returns true. Else, returns false.
 */
export function potentiallyUpdate(code: string, pubkey: string): boolean {
    if (!codeExists(code)) return false;

    db().prepare(`UPDATE conduit_instances SET public_key = ? WHERE code = ?`).run(pubkey, code);
    return true;
}
