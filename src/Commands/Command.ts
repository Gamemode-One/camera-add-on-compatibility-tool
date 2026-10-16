import fs from "fs";
import Utils from "../Utils.ts";

/** Shared command-line behaviour: parsing arguments, checking paths, and reporting errors and exiting */
export default abstract class Command {
    /** Prints each line to stderr, then exits with status 1 */
    public static fail(...lines: string[]): never {
        for (const line of lines) console.error(line);
        process.exit(1);
    }

    /**
     * Splits the command-line arguments into positional ones and the listed flags (e.g. `--all-assets`).
     * Fails with `usage` when there are fewer than `minPositional` positional arguments.
     */
    public static parseArgs(
        usage: string[],
        minPositional: number,
        knownFlags: string[] = []
    ): { positional: string[]; flags: Set<string> } {
        const argv = process.argv.slice(2);
        const flags = new Set(argv.filter((arg) => knownFlags.includes(arg)));
        const positional = argv.filter((arg) => !knownFlags.includes(arg));
        if (positional.length < minPositional) Command.fail(...usage);
        return { positional, flags };
    }

    /** Fails unless `target` exists; with `kind` "file", it must also be a regular file */
    public static requirePath(target: string, what: string, kind: "any" | "file" = "any"): void {
        const exists = fs.existsSync(target) && (kind === "any" || fs.statSync(target).isFile());
        if (!exists) Command.fail(`Error: ${what} does not exist: ${target}`);
    }

    /** Runs a command's work; an error it throws is reported the same way as bad arguments */
    public static async guard(work: () => Promise<void>): Promise<void> {
        try {
            await work();
        } catch (err) {
            Command.fail(`\nError: ${Utils.errorMessage(err)}`);
        }
    }
}
