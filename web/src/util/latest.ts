/**
 * Hands out increasing tokens so an async handler can tell whether a newer call started while it
 * was waiting. A handler takes `next()` on entry and only applies its result if `isCurrent(token)`
 * still holds after its awaits, so a slow older update never overwrites a newer one.
 */
export class LatestOnly {
    private counter = 0;

    next(): number {
        return ++this.counter;
    }

    isCurrent(token: number): boolean {
        return token === this.counter;
    }
}
