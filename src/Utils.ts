import fs from "fs";
import path from "path";
import stripJsonComments from "strip-json-comments";
import Data from "./Data.ts";

export default class Utils {
    /** Every file under `dir`, recursively, whose name passes `include` */
    public static walkFiles(dir: string, include: (fileName: string) => boolean = () => true): string[] {
        return fs
            .readdirSync(dir, { recursive: true, withFileTypes: true })
            .filter((entry) => entry.isFile() && include(entry.name))
            .map((entry) => path.join(entry.parentPath, entry.name));
    }

    /** Parses a JSON file that may contain comments */
    public static readJsonc<T>(filePath: string): T {
        // Strip a UTF-8 BOM if present
        const text = fs.readFileSync(filePath, "utf-8");
        const bom = String.fromCharCode(0xfeff);
        const textWithoutBom = text.startsWith(bom) ? text.slice(1) : text;
        return JSON.parse(stripJsonComments(textWithoutBom)) as T;
    }

    /** Parses a JSON file that may contain comments; warns and returns undefined when it can't be read */
    public static tryReadJsonc<T>(filePath: string, kind: string): T | undefined {
        try {
            return Utils.readJsonc<T>(filePath);
        } catch (err) {
            Utils.warnSkipped(kind, filePath, err);
            return undefined;
        }
    }

    /** Warns that a pack file was left out because it could not be read */
    public static warnSkipped(kind: string, filePath: string, err: unknown): void {
        console.warn(`  Warning: skipping unreadable ${kind} file ${Utils.displayPath(filePath)}: ${Utils.errorMessage(err)}`);
    }

    /** The message of a caught error, which may not be an `Error` */
    public static errorMessage(err: unknown): string {
        return err instanceof Error ? err.message : String(err);
    }

    /** A path relative to the working directory, for logs */
    public static displayPath(filePath: string): string {
        return path.relative(process.cwd(), filePath) || ".";
    }

    /** Escapes a value for embedding in a JSON string, as a string literal */
    public static escapeJson(value: unknown): string {
        return JSON.stringify(JSON.stringify(value));
    }

    /** Every JSON file under `dir`; files that can't be read are warned about and left out, as are files holding just `null` */
    public static readJsonFilesInDir<T>(dir: string, kind: string): T[] {
        const files: T[] = [];
        for (const filePath of Utils.walkFiles(dir, (name) => name.endsWith(Data.JsonExtension))) {
            const file = Utils.tryReadJsonc<T | null>(filePath, kind);
            if (file !== undefined && file !== null) files.push(file);
        }
        return files;
    }

    public static stripNamespace(id: string): string {
        return id.replace(Data.VanillaNamespacePattern, "");
    }
}
