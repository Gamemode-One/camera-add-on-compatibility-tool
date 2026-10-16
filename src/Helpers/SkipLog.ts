import { type SkipEntry } from "../Types.ts";

/** Records the items a builder left out of its output, with the reason, so they can be listed in the report */
export default class SkipLog {
    private readonly entries: SkipEntry[] = [];

    public get isEmpty(): boolean {
        return this.entries.length === 0;
    }

    public add(id: string, reason: string): void {
        this.entries.push({ id, reason });
    }

    /** A report section listing the skipped items, or an empty string when nothing was skipped */
    public toMarkdown(title: string): string {
        if (this.isEmpty) return "";
        const lines = this.entries.map((e) => `- ${e.id}: ${e.reason}`).join("\n");
        return `## ${title} (${this.entries.length})\n\n${lines}\n\n`;
    }
}
