/**
 * @returns whether a ready check just started. The client answers 404 outside of queue, so the
 * previous state is often missing rather than "Invalid"; any change into InProgress counts.
 */
export function isNewReadyCheck(prev: string | null | undefined, next: string | null | undefined): boolean {
    return next === "InProgress" && prev !== "InProgress";
}

/**
 * @returns the local time (ms) at which the ready check ends, given when its update arrived and
 * the seconds the client says have already passed out of the total
 */
export function readyCheckDeadline(receivedAt: number, timerElapsed: number, total: number): number {
    return receivedAt + (total - timerElapsed) * 1000;
}

/**
 * @returns the whole seconds left until the deadline, never negative
 */
export function secondsLeft(deadline: number, now: number): number {
    return Math.max(0, Math.ceil((deadline - now) / 1000));
}
