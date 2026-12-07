/**
 * Keeps the screen on while at least one part of the app asks for it (e.g. while in queue or champ select).
 * Without this, phones lock after a short while, which suspends the page and drops the connection, so the
 * user would miss the ready check. The browser releases the lock whenever the page is hidden; it is taken
 * again once the page becomes visible.
 */

const reasons = new Set<string>();
let sentinel: WakeLockSentinel | null = null;
let pending: Promise<void> | null = null;

/**
 * Turns the wake lock on or off for the specified reason. The screen is kept on while any reason is active.
 */
export function setWakeLock(reason: string, active: boolean) {
    if (active) reasons.add(reason);
    else reasons.delete(reason);

    sync();
}

/**
 * Releases the wake lock for all reasons, e.g. once the connection to the computer is gone.
 */
export function clearWakeLocks() {
    reasons.clear();
    sync();
}

function sync() {
    // Wait for an in-flight request to finish, then reconsider.
    if (pending) {
        pending.then(sync);
        return;
    }

    const wanted = reasons.size > 0 && document.visibilityState === "visible";

    if (wanted && !sentinel && "wakeLock" in navigator) {
        pending = navigator.wakeLock.request("screen").then(lock => {
            sentinel = lock;
            lock.addEventListener("release", () => {
                if (sentinel === lock) sentinel = null;
            });
        }).catch(() => {
            // Not allowed (e.g. low battery mode). Nothing we can do.
        }).finally(() => {
            pending = null;
        });
        pending.then(sync);
    } else if (!wanted && sentinel) {
        const lock = sentinel;
        sentinel = null;
        lock.release().catch(() => {});
    }
}

if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", sync);
}
