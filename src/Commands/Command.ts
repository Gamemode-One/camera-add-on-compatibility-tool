import fs from "fs";
import { parseArgs } from "node:util";
import { type CommandSpec } from "../Types.ts";

export default abstract class Command {
    protected readonly positional: string[];
    protected readonly flags: Set<string>;

    protected constructor(spec: CommandSpec) {
        const knownFlags = spec.flags ?? [];
        const { values, positionals } = parseArgs({
            args: process.argv.slice(2),
            allowPositionals: true,
            strict: false,
            options: Object.fromEntries(knownFlags.map((flag) => [flag.slice(2), { type: "boolean" as const }])),
        });

        this.flags = new Set(knownFlags.filter((flag) => values[flag.slice(2)] === true));
        this.positional = positionals;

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
