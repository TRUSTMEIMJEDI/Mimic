import type { ChampSelectApi } from "./champ-select";

/**
 * @returns the champ select component that the specified child component is rendered in
 *
 * This lives in its own module so that the child components don't import champ-select.ts at runtime:
 * champ-select.ts imports the children, and that import cycle breaks module initialization.
 */
export function champSelectOf(vm: { $parent: unknown }): ChampSelectApi {
    return vm.$parent as unknown as ChampSelectApi;
}
