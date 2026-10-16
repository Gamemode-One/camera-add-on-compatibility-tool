import fs from "fs";
import path from "path";
import BuildBlocksDefFromResourcePack from "../Steps/BuildBlocksDefFromResourcePack.ts";
import BuildEntitiesDefFromResourcePack from "../Steps/BuildEntitiesDefFromResourcePack.ts";
import BuildBlocksDefFromBehaviorPack from "../Steps/BuildBlocksDefFromBehaviorPack.ts";
import { type BlockEntry, type EntityEntry } from "../Types.ts";
import Utils from "../Utils.ts";

export default class ConvertMinecraftPacks {
    private readonly rpDir: string;
    private readonly bpDir: string | null;
    private readonly outputDir: string;
    private readonly copyAllAssets: boolean;

    public constructor(rpPath: string, outputPath: string, bpPath?: string, copyAllAssets = false) {
        this.copyAllAssets = copyAllAssets;
        this.rpDir = path.resolve(rpPath);
        this.bpDir = bpPath ? path.resolve(bpPath) : null;
        this.outputDir = path.resolve(outputPath);
    }

    private static collectTextureReferences(blocks: Record<string, BlockEntry>, entities: Record<string, EntityEntry>): Set<string> {
        const textures = new Set<string>();

        const addTexture = (texture: string | undefined) => {
            if (texture) {
                textures.add(texture);
            }
        };

        const addEntry = (entry: BlockEntry) => {
            if (entry.type === "model") return addTexture(entry.texture);
            const texture = Utils.unitTexture(entry);
            if (typeof texture === "string") addTexture(texture);
            else for (const face of Object.values(texture ?? {})) addTexture(face);
        };

        for (const block of Object.values(blocks)) {
            addEntry(block);
            for (const variant of block.variants ?? []) addEntry(variant.entry);
        }

        for (const entity of Object.values(entities)) {
            addTexture(entity.texture);
            for (const variant of entity.variants ?? []) {
                addTexture(variant.entry.texture);
            }
        }

        return textures;
    }

    private static collectGeometryReferences(blocks: Record<string, BlockEntry>, entities: Record<string, EntityEntry>): Set<string> {
        const geometries = new Set<string>();

        const addGeometry = (geometry: string | undefined) => {
            if (geometry) {
                geometries.add(geometry);
            }
        };

        for (const block of Object.values(blocks)) {
            if (block.type === "model") {
                addGeometry(block.geometry);
            }

            for (const variant of block.variants ?? []) {
                if (variant.entry.type === "model") {
                    addGeometry(variant.entry.geometry);
                }
            }
        }

        for (const entity of Object.values(entities)) {
            addGeometry(entity.geometry);
            for (const variant of entity.variants ?? []) {
                addGeometry(variant.entry.geometry);
            }
        }

        return geometries;
    }

    private static copyFile(src: string, dest: string): boolean {
        if (!fs.existsSync(src)) return false;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
        return true;
    }

    /** Copies every file under `<rp>/<subdir>` matching `pattern`, preserving relative paths. Returns the number copied. */
    private copyAllFiles(subdir: string, pattern: RegExp): number {
        const srcRoot = path.join(this.rpDir, subdir);
        if (!fs.existsSync(srcRoot)) return 0;

        let copied = 0;
        const walk = (dir: string) => {
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const srcPath = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    walk(srcPath);
                } else if (pattern.test(entry.name)) {
                    const dest = path.join(this.outputDir, path.relative(this.rpDir, srcPath));
                    if (ConvertMinecraftPacks.copyFile(srcPath, dest)) copied++;
                }
            }
        };
        walk(srcRoot);
        return copied;
    }

    /** Writes the blocks and entities definitions, using `texture` for units where every face matches */
    private writeDefinitions(blocks: Record<string, BlockEntry>, entities: Record<string, EntityEntry>): void {
        const defsDir = path.join(this.outputDir, "definitions");
        const blockDefPath = path.join(defsDir, "blocks.json");
        const entityDefPath = path.join(defsDir, "entities.json");

        fs.mkdirSync(defsDir, { recursive: true });
        // Definitions use `texture` for units, collapsed to a single path where every face matches
        Utils.normalizeUnitTextures(blocks);
        fs.writeFileSync(blockDefPath, JSON.stringify(blocks, null, 2));
        fs.writeFileSync(entityDefPath, JSON.stringify(entities, null, 2));
    }

    /** Writes report.md listing the blocks and entities that were skipped, if there are any */
    private writeReport(): void {
        const skippedBlocks = BuildBlocksDefFromResourcePack.getSkippedBlocks();
        const skippedEntities = BuildEntitiesDefFromResourcePack.getSkippedEntities();
        if (skippedBlocks.length === 0 && skippedEntities.length === 0) return;

        let reportContent = "# Extraction Report\n\n";
        reportContent += `Generated: ${new Date().toISOString()}\n\n`;

        if (skippedBlocks.length > 0) {
            reportContent += `## Skipped Blocks (${skippedBlocks.length})\n\n`;
            reportContent += skippedBlocks.map((b) => `- ${b.id}: ${b.reason}`).join("\n");
            reportContent += "\n\n";
        }

        if (skippedEntities.length > 0) {
            reportContent += `## Skipped Entities (${skippedEntities.length})\n\n`;
            reportContent += skippedEntities.map((e) => `- ${e.id}: ${e.reason}`).join("\n");
            reportContent += "\n\n";
        }

        fs.writeFileSync(path.join(this.outputDir, "report.md"), reportContent);
    }

    /** Copies each referenced texture, trying png, then tga, then json. Returns how many were copied. */
    private copyReferencedTextures(textureReferences: Set<string>): number {
        let copied = 0;
        for (const textureRef of textureReferences) {
            const copiedAny = ["png", "tga", "json"].some((ext) =>
                ConvertMinecraftPacks.copyFile(
                    path.join(this.rpDir, `${textureRef}.${ext}`),
                    path.join(this.outputDir, `${textureRef}.${ext}`)
                )
            );
            if (copiedAny) copied++;
        }
        return copied;
    }

    /** Copies the geometry files under `srcDir` that define a referenced geometry. Returns the number copied. */
    private copyReferencedGeometries(srcDir: string, destDir: string, geometryReferences: Set<string>): number {
        let copied = 0;
        for (const file of fs.readdirSync(srcDir)) {
            const srcPath = path.join(srcDir, file);
            const destPath = path.join(destDir, file);

            if (fs.statSync(srcPath).isDirectory()) {
                copied += this.copyReferencedGeometries(srcPath, destPath, geometryReferences);
            } else if (file.endsWith(".json")) {
                try {
                    if (ConvertMinecraftPacks.referencesGeometry(srcPath, geometryReferences)) {
                        fs.mkdirSync(path.dirname(destPath), { recursive: true });
                        fs.copyFileSync(srcPath, destPath);
                        copied++;
                    }
                } catch {
                    // Silently skip files that aren't valid geometry files
                }
            }
        }
        return copied;
    }

    /** Whether a geometry file defines any of the referenced geometry ids */
    private static referencesGeometry(filePath: string, geometryReferences: Set<string>): boolean {
        const geoFile = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        const fileGeometries = new Set<string>();

        const geometryList = geoFile["minecraft:geometry"];
        if (geometryList && Array.isArray(geometryList)) {
            for (const geo of geometryList) {
                const identifier = geo.description?.identifier;
                if (identifier) fileGeometries.add(identifier.replace(/^minecraft:/, ""));
            }
        }

        // Old format: top-level "geometry.<id>" or "geometry.<id>:<parent>" keys
        for (const key of Object.keys(geoFile)) {
            if (!key.startsWith("geometry.")) continue;
            fileGeometries.add(key.split(":")[0]);
        }

        return [...geometryReferences].some((ref) => fileGeometries.has(ref));
    }

    public async run(): Promise<void> {
        if (!fs.existsSync(this.rpDir)) {
            console.error(`Error: Resource pack path does not exist: ${this.rpDir}`);
            process.exit(1);
        }

        if (this.bpDir && !fs.existsSync(this.bpDir)) {
            console.error(`Error: Behavior pack path does not exist: ${this.bpDir}`);
            process.exit(1);
        }

        try {
            console.log(`\nGenerating silver pack for: ${this.rpDir}`);
            if (this.bpDir) {
                console.log(`Using behavior pack: ${this.bpDir}`);
            }

            fs.mkdirSync(this.outputDir, { recursive: true });

            // Build blocks and entities
            let blocks: Record<string, BlockEntry>;
            if (this.bpDir) {
                blocks = BuildBlocksDefFromBehaviorPack.buildBlocksFromBehaviorPack(this.bpDir, this.rpDir);
                console.log(`  Behavior pack blocks: ${Object.keys(blocks).length}`);
            } else {
                blocks = BuildBlocksDefFromResourcePack.buildBlocksFromResourcePack(this.rpDir);
            }
            const entities = BuildEntitiesDefFromResourcePack.buildEntitiesFromResourcePack(this.rpDir);

            this.writeDefinitions(blocks, entities);
            console.log(`\nTotal blocks: ${Object.keys(blocks).length}`);
            console.log(`Total entities: ${Object.keys(entities).length}`);
            this.writeReport();

            // Copy referenced textures
            console.log("\nCopying textures…");
            const textureReferences = ConvertMinecraftPacks.collectTextureReferences(blocks, entities);
            const texturesCopied = this.copyReferencedTextures(textureReferences);
            console.log(`  textures: ${texturesCopied}/${textureReferences.size}`);

            if (this.copyAllAssets) {
                console.log("\nCopying all textures…");
                console.log(`  textures: ${this.copyAllFiles("textures", /\.(png|tga)$/i)}`);
            }

            // Copy referenced geometries
            console.log("\nCopying geometries…");
            const geometryReferences = ConvertMinecraftPacks.collectGeometryReferences(blocks, entities);
            const modelsDir = path.join(this.rpDir, "models");
            const geometriesCopied =
                fs.existsSync(modelsDir) && geometryReferences.size > 0
                    ? this.copyReferencedGeometries(modelsDir, path.join(this.outputDir, "models"), geometryReferences)
                    : 0;
            console.log(`  geometries: ${geometriesCopied}`);

            if (this.copyAllAssets) {
                console.log("\nCopying all models…");
                console.log(`  models: ${this.copyAllFiles("models", /\.json$/i)}`);
            }

            console.log(`\nOutput: ${this.outputDir}`);
            console.log(`Done at ${Utils.now()}.`);
        } catch (err) {
            console.error(`\nError: ${err instanceof Error ? err.message : String(err)}`);
            process.exit(1);
        }
    }

    public static async main() {
        const rawArgs = process.argv.slice(2);
        const copyAllAssets = rawArgs.includes("--all-assets");
        const args = rawArgs.filter((arg) => arg !== "--all-assets");

        if (args.length < 2) {
            console.error("Usage: npm run convert-minecraft-pack <resource-pack-path> [behavior-pack-path] <output-path> [--all-assets]");
            console.error("  resource-pack-path:  Path to the resource pack");
            console.error("  behavior-pack-path:  (Optional) Path to the behavior pack");
            console.error("  output-path:         Output directory for silverpack");
            console.error("  --all-assets:      Copy every texture and model in the pack, not just those referenced");
            process.exit(1);
        }

        const rpPath = args[0];
        let bpPath: string | undefined;
        let outputPath: string;

        if (args.length === 2) {
            outputPath = args[1];
        } else {
            bpPath = args[1];
            outputPath = args[2];
        }

        const instance = new ConvertMinecraftPacks(rpPath, outputPath, bpPath, copyAllAssets);
        await instance.run();
    }
}

ConvertMinecraftPacks.main();
