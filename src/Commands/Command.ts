import fs from "fs";
import { type CommandSpec } from "../Types.ts";

export default abstract class Command {
    protected readonly positional: string[];
    protected readonly flags: Set<string>;

    protected constructor(spec: CommandSpec) {
        const argv = process.argv.slice(2);
        const knownFlags = spec.flags ?? [];
        this.flags = new Set(argv.filter((arg) => knownFlags.includes(arg)));
        this.positional = argv.filter((arg) => !knownFlags.includes(arg));

        // If too few positional arguments were provided, print the usage and exit
        if (this.positional.length < spec.minPositional) this.fail(...spec.usage);
    }

    public fail(...lines: string[]): never {
        for (const line of lines) console.error(line);
        process.exit(1);
    }

    public requirePath(target: string, what: string, kind: "any" | "file" = "any"): void {
        if (!fs.existsSync(target)) this.fail(`Error: path does not exist: ${target}`);
        if (kind === "file" && !fs.statSync(target).isFile()) this.fail(`Error: ${target} is not a ${what}`);
    }
}
