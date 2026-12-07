
// Represents a result from the LCU api.
export interface Result {
    // Status code of the API call.
    status: number;
    // Parsed JSON of the response body.
    content: any;
}

/**
 * The part of the root component that child components use to talk to the League client.
 * Children reach it through `this.$root`; this interface gives that access a proper type.
 */
export interface RootApi {
    ddragonVersion: string;
    observe(path: RegExp | string, handler: (result: Result) => void): void;
    unobserve(path: RegExp | string): void;
    request(path: string, method?: string, body?: string): Promise<Result>;
    showNotification(content: string): void;
}

/**
 * @returns the root component of the app that the specified component belongs to
 */
export function rootOf(vm: { $root: unknown }): RootApi {
    return vm.$root as unknown as RootApi;
}

// localStorage key of the code we last connected to successfully. Used to connect automatically on launch.
export const AUTO_CONNECT_KEY = "autoConnectCode";
