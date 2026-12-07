/**
 * Very simple semver-ish implementation of the Conduit version
 * so we can perform some checks based on its version.
 */
export default class Version {
    public readonly major: number;
    public readonly minor: number;
    public readonly patch: number;

    constructor(version: string) {
        const [major, minor, patch] = version.split(".");

        this.major = +major || 0;
        this.minor = +minor || 0;
        this.patch = +patch || 0;
    }

    /**
     * @returns whether this version is strictly newer than the specified version
     */
    greaterThan(major: number, minor: number, patch: number): boolean {
        if (this.major !== major) return this.major > major;
        if (this.minor !== minor) return this.minor > minor;
        return this.patch > patch;
    }
}
