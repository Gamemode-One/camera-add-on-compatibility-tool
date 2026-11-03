import fs from "fs";
import { parseArgs } from "node:util";
import path from "path";

/** What a command accepts from the command line */
interface CommandSpec {
    /** Printed when too few positional arguments are given */
    usage: string[];
    minPositional: number;
    /** Flags to recognise, e.g. `--all-assets`; they are kept out of the positional arguments */
    flags?: string[];
}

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

    /** Runs the command, then reports when it finished and how long it took */
    public async execute(): Promise<void> {
        const start = performance.now();
        await this.run();
        const seconds = ((performance.now() - start) / 1000).toFixed(1);
        this.log(`Done at ${new Date().toLocaleTimeString()} (${seconds}s)`);
    }

    public fail(...lines: string[]): never {
        for (const line of lines) console.error(line);
        process.exit(1);
    }

    public log(...lines: string[]): void {
        for (const line of lines) console.log(line);
    }

    /** Exits with an error naming `what` when `target` is missing, or is a directory where a file is required */
    public requirePath(target: string, what: string, kind: "any" | "file" = "any"): void {
        if (!fs.existsSync(target)) this.fail(`Error: ${what} not found: ${target}`);
        if (kind === "file" && !fs.statSync(target).isFile()) this.fail(`Error: ${what} is a directory, not a file: ${target}`);
    }

    protected abstract run(): Promise<void>;

    /** Writes a file, creating its folder if needed */
    protected writeFile(filePath: string, contents: string | Uint8Array): void {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, contents);
    }
}
