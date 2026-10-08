import fs from "fs";
import path from "path";
import { buildBlocksFromResourcePack, getSkippedBlocks } from "../Steps/BuildBlocksDefFromResourcePack.ts";
import { buildEntitiesFromResourcePack, getSkippedEntities } from "../Steps/BuildEntitiesDefFromResourcePack.ts";
import { buildBlocksFromBehaviorPack } from "../Steps/BuildBlocksDefFromBehaviorPack.ts";
import { type BlockEntry, type EntityEntry } from "../Types.ts";
import Utils from "../Utils.ts";

export default class ConvertMinecraftPacks {
    private rpDir: string;
    private bpDir: string | null;
    private outputDir: string;
    private copyAllAssets: boolean;

    constructor(rpPath: string, outputPath: string, bpPath?: string, copyAllAssets = false) {
        this.copyAllAssets = copyAllAssets;
        this.rpDir = path.resolve(rpPath);
        this.bpDir = bpPath ? path.resolve(bpPath) : null;
        this.outputDir = path.resolve(outputPath);
    }

    private static collectTextureReferences(
        blocks: Record<string, BlockEntry>,
        entities: Record<string, EntityEntry>,
    ): Set<string> {
        const textures = new Set<string>();

        const addTexture = (texture: string | undefined) => {
            if (texture) {
                textures.add(texture);
            }
        };

        for (const block of Object.values(blocks)) {
            if (block.type === "unit") {
                const blockTextures = block.textures as any;
                if (typeof blockTextures === "string") {
                    addTexture(blockTextures);
                } else if (typeof blockTextures === "object") {
                    for (const texture of Object.values(blockTextures ?? {})) {
                        addTexture(texture as string);
                    }
                }
            } else if (block.type === "model") {
                addTexture(block.texture);
            }

            for (const variant of block.variants ?? []) {
                const entry = variant.entry as any;
                if (entry.type === "unit") {
                    if (typeof entry.textures === "string") {
                        addTexture(entry.textures);
                    } else if (typeof entry.textures === "object") {
                        for (const texture of Object.values(entry.textures ?? {})) {
                            addTexture(texture as string);
                        }
                    }
                } else if (entry.type === "model") {
                    addTexture(entry.texture);
                }
            }
        }

        for (const entity of Object.values(entities)) {
            addTexture(entity.texture);
            for (const variant of entity.variants ?? []) {
                addTexture(variant.entry.texture);
            }
        }

        return textures;
    }

    private static collectGeometryReferences(
        blocks: Record<string, BlockEntry>,
        entities: Record<string, EntityEntry>,
    ): Set<string> {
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
                const entry = variant.entry as any;
                if (entry.type === "model") {
                    addGeometry(entry.geometry);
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

    async run(): Promise<void> {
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
                blocks = buildBlocksFromBehaviorPack(this.bpDir, this.rpDir);
                console.log(`  Behavior pack blocks: ${Object.keys(blocks).length}`);
            } else {
                blocks = buildBlocksFromResourcePack(this.rpDir);
            }
            const entities = buildEntitiesFromResourcePack(this.rpDir);

            // Write silverpack files
            const defsDir = path.join(this.outputDir, "definitions");
            const blockDefPath = path.join(defsDir, "blocks.json");
            const entityDefPath = path.join(defsDir, "entities.json");

            fs.mkdirSync(defsDir, { recursive: true });
            fs.writeFileSync(blockDefPath, JSON.stringify(blocks, null, 2));
            fs.writeFileSync(entityDefPath, JSON.stringify(entities, null, 2));

            console.log(`\nTotal blocks: ${Object.keys(blocks).length}`);
            console.log(`Total entities: ${Object.keys(entities).length}`);

            // Generate report of skipped items
            const skippedBlocks = getSkippedBlocks();
            const skippedEntities = getSkippedEntities();
            if (skippedBlocks.length > 0 || skippedEntities.length > 0) {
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

                const reportPath = path.join(this.outputDir, "report.md");
                fs.writeFileSync(reportPath, reportContent);
            }

            // Copy referenced textures
            console.log(`\nCopying textures…`);
            const textureReferences = ConvertMinecraftPacks.collectTextureReferences(blocks, entities);
            let texturesCopied = 0;

            for (const textureRef of textureReferences) {
                const pngSrc = path.join(this.rpDir, textureRef + ".png");
                const tgaSrc = path.join(this.rpDir, textureRef + ".tga");
                const jsonSrc = path.join(this.rpDir, textureRef + ".json");

                if (ConvertMinecraftPacks.copyFile(pngSrc, path.join(this.outputDir, textureRef + ".png"))) {
                    texturesCopied++;
                } else if (ConvertMinecraftPacks.copyFile(tgaSrc, path.join(this.outputDir, textureRef + ".tga"))) {
                    texturesCopied++;
                } else if (ConvertMinecraftPacks.copyFile(jsonSrc, path.join(this.outputDir, textureRef + ".json"))) {
                    texturesCopied++;
                }
            }
            console.log(`  textures: ${texturesCopied}/${textureReferences.size}`);

            if (this.copyAllAssets) {
                console.log(`\nCopying all textures…`);
                console.log(`  textures: ${this.copyAllFiles("textures", /\.(png|tga)$/i)}`);
            }

            // Copy referenced geometries
            console.log(`\nCopying geometries…`);
            const geometryReferences = ConvertMinecraftPacks.collectGeometryReferences(blocks, entities);
            let geometriesCopied = 0;

            const modelsDir = path.join(this.rpDir, "models");
            if (fs.existsSync(modelsDir) && geometryReferences.size > 0) {
                const copyGeometriesRecursive = (srcDir: string, destDir: string) => {
                    for (const file of fs.readdirSync(srcDir)) {
                        const srcPath = path.join(srcDir, file);
                        const destPath = path.join(destDir, file);
                        const stat = fs.statSync(srcPath);

                        if (stat.isDirectory()) {
                            copyGeometriesRecursive(srcPath, destPath);
                        } else if (file.endsWith(".json")) {
                            try {
                                const content = fs.readFileSync(srcPath, "utf-8");
                                const geoFile = JSON.parse(content);
                                const fileGeometries = new Set<string>();

                                const geometryList = geoFile["minecraft:geometry"];
                                if (geometryList && Array.isArray(geometryList)) {
                                    for (const geo of geometryList) {
                                        const identifier = geo.description?.identifier;
                                        if (identifier) {
                                            const stripped = identifier.replace(/^minecraft:/, "");
                                            fileGeometries.add(stripped);
                                        }
                                    }
                                }

                                // Old format: top-level "geometry.<id>" or "geometry.<id>:<parent>" keys
                                for (const key of Object.keys(geoFile)) {
                                    if (!key.startsWith("geometry.")) continue;
                                    fileGeometries.add(key.split(":")[0]);
                                }

                                let shouldCopy = false;
                                for (const ref of geometryReferences) {
                                    if (fileGeometries.has(ref)) {
                                        shouldCopy = true;
                                        break;
                                    }
                                }

                                if (shouldCopy) {
                                    fs.mkdirSync(path.dirname(destPath), { recursive: true });
                                    fs.copyFileSync(srcPath, destPath);
                                    geometriesCopied++;
                                }
                            } catch (err) {
                                // Silently skip files that aren't valid geometry files
                            }
                        }
                    }
                };

                copyGeometriesRecursive(modelsDir, path.join(this.outputDir, "models"));
            }
            console.log(`  geometries: ${geometriesCopied}`);

            if (this.copyAllAssets) {
                console.log(`
Copying all models…`);
                console.log(`  models: ${this.copyAllFiles("models", /\.json$/i)}`);
            }

            console.log(`\nOutput: ${this.outputDir}`);
            console.log(`Done at ${Utils.now()}.`);
        } catch (err: any) {
            console.error(`\nError: ${err.message}`);
            process.exit(1);
        }
    }

    static async main() {
        const rawArgs = process.argv.slice(2);
        const copyAllAssets = rawArgs.includes("--all-assets");
        const args = rawArgs.filter((arg) => arg !== "--all-assets");

        if (args.length < 2) {
            console.error(
                "Usage: npm run convert-minecraft-pack <resource-pack-path> [behavior-pack-path] <output-path> [--all-assets]",
            );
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
