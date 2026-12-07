import { DatabaseSync, type StatementSync } from "node:sqlite";

interface ConduitInstance {
    code: string;
    public_key: string;
}

interface Statements {
    codeExists: StatementSync;
    findByPublicKey: StatementSync;
    insert: StatementSync;
    lookup: StatementSync;
    updatePublicKey: StatementSync;
}

let statements: Statements | undefined;

/**
 * Creates or loads the sqlite database and prepares the statements used by this module.
 */
export function create() {
    const database = new DatabaseSync("database.db");

    database.exec(`
        CREATE TABLE IF NOT EXISTS \`conduit_instances\` (
            \`code\`	    TEXT,
            \`public_key\`	TEXT,
            PRIMARY KEY(\`code\`)
        );

        -- generateCode looks instances up by public key on every /register.
        CREATE INDEX IF NOT EXISTS \`conduit_instances_public_key\` ON \`conduit_instances\` (\`public_key\`);
    `);

    // Prepare every statement once instead of on every call.
    statements = {
        codeExists: database.prepare(`SELECT 1 FROM conduit_instances WHERE code = ? LIMIT 1`),
        findByPublicKey: database.prepare(`SELECT * FROM conduit_instances WHERE public_key = ? LIMIT 1`),
        insert: database.prepare(`INSERT INTO conduit_instances VALUES (?, ?)`),
        lookup: database.prepare(`SELECT * FROM conduit_instances WHERE code = ? LIMIT 1`),
        updatePublicKey: database.prepare(`UPDATE conduit_instances SET public_key = ? WHERE code = ?`)
    };
}

function stmts(): Statements {
    if (!statements) throw new Error("Database not loaded yet.");
    return statements;
}

/**
 * @returns whether an entry with the specified code exists
 */
function codeExists(code: string): boolean {
    return stmts().codeExists.get(code) !== undefined;
}

/**
 * Generates a new unique code for the specified public key and returns that key.
 * Either inserts the public key in the database, or returns the existing code
 * if it already existed.
 */
export function generateCode(pubkey: string): string {
    const existing = stmts().findByPublicKey.get(pubkey) as ConduitInstance | undefined;
    if (existing) return existing.code;

    let code: string;
    do {
        // Generate a random 6 digit number as code, until we find one that isn't taken.
        code = (Math.floor(Math.random() * 900000) + 100000).toString();
    } while (codeExists(code));

    stmts().insert.run(code, pubkey);
    return code;
}

/**
 * Looks up the public key belonging to the specified code. Returns either the
 * key, or null if not found.
 */
export function lookup(code: string): ConduitInstance | null {
    const entry = stmts().lookup.get(code) as ConduitInstance | undefined;
    return entry || null;
}

/**
 * Checks if the specified code is still a valid entry. If yes, updates the pubkey for
 * said code and returns true. Else, returns false.
 */
export function potentiallyUpdate(code: string, pubkey: string): boolean {
    // A single UPDATE both checks that the code exists and stores the key.
    return Number(stmts().updatePublicKey.run(pubkey, code).changes) > 0;
}
