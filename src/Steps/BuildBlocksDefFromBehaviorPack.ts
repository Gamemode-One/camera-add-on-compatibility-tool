import fs from "fs";
import path from "path";
import { type BlockEntry, type TerrainData } from "../Types.ts";
import Utils from "../Utils.ts";

interface MaterialInstance {
    texture?: string;
}

interface BlockComponents {
    "minecraft:geometry"?: string | { identifier?: string };
    "minecraft:material_instances"?: MaterialInstance[] | Record<string, MaterialInstance>;
}

interface BlockDescription {
    identifier: string;
}

interface BlockDefinition {
    format_version: string;
    "minecraft:block": {
        description: BlockDescription;
        components?: BlockComponents;
    };
}

export default class BuildBlocksDefFromBehaviorPack {
    private static stripJsonComments(content: string): string {
        return content
            .replace(/\/\/.*$/gm, "")
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .trim();
    }

    private static extractPerFaceTextures(
        instances: MaterialInstance[] | Record<string, MaterialInstance> | undefined
    ): Record<string, string> | null {
        if (!instances || Array.isArray(instances)) return null;

        const faceMap = instances as Record<string, MaterialInstance>;
        const result: Record<string, string> = {};
        const faceMapping: Record<string, string[]> = {
            "*": ["Up", "Down", "North", "South", "East", "West"],
            up: ["Up"],
            down: ["Down"],
            north: ["North"],
            south: ["South"],
            east: ["East"],
            west: ["West"],
        };

        for (const [key, directionNames] of Object.entries(faceMapping)) {
            const texture = faceMap[key]?.texture;
            if (texture) {
                for (const dir of directionNames) {
                    result[dir] = texture;
                }
            }
        }

        return Object.keys(result).length > 0 ? result : null;
    }

    private static extractTextureNameFromMaterialInstances(
        instances: MaterialInstance[] | Record<string, MaterialInstance> | undefined
    ): string | undefined {
        if (!instances) return undefined;

        if (Array.isArray(instances)) {
            return instances[0]?.texture;
        }

        const faceMap = instances as Record<string, MaterialInstance>;
        const wildcard = faceMap["*"]?.texture;
        if (wildcard) return wildcard;

        const faceOrder = ["up", "down", "north", "south", "east", "west"];
        for (const face of faceOrder) {
            const texture = faceMap[face]?.texture;
            if (texture) return texture;
        }

        for (const instance of Object.values(faceMap)) {
            if (instance.texture) return instance.texture;
        }

        return undefined;
    }

    private static resolveTextureToPath(textureName: string, terrainData: TerrainData): string {
        const entry = terrainData[textureName];
        if (entry) {
            const texPath = Utils.terrainTexturePath(entry);
            if (texPath) {
                return texPath.replace(/\.(png|tga)$/i, "");
            }
        }

        return `textures/${textureName}`;
    }

    private static resolvePerFaceTextures(faceTextures: Record<string, string>, terrainData: TerrainData): Record<string, string> {
        const result: Record<string, string> = {};
        for (const [face, textureName] of Object.entries(faceTextures)) {
            result[face] = BuildBlocksDefFromBehaviorPack.resolveTextureToPath(textureName, terrainData);
        }
        return result;
    }

    private static walkBlockFiles(dir: string, callback: (filePath: string) => void): void {
        for (const file of fs.readdirSync(dir)) {
            const filePath = path.join(dir, file);
            const stat = fs.statSync(filePath);

            if (stat.isDirectory()) {
                BuildBlocksDefFromBehaviorPack.walkBlockFiles(filePath, callback);
            } else if (file.endsWith(".json")) {
                callback(filePath);
            }
        }
    }

    public static buildBlocksFromBehaviorPack(bpDir: string, rpDir: string): Record<string, BlockEntry> {
        const blocks: Record<string, BlockEntry> = {};
        const blocksPath = path.join(bpDir, "blocks");
        const terrainPath = path.join(rpDir, "textures/terrain_texture.json");

        if (!fs.existsSync(blocksPath)) {
            return blocks;
        }

        let terrainData: TerrainData = {};
        if (fs.existsSync(terrainPath)) {
            const fullTerrainFile: { texture_data?: TerrainData } = JSON.parse(fs.readFileSync(terrainPath, "utf-8"));
            terrainData = fullTerrainFile.texture_data ?? {};
        }

        BuildBlocksDefFromBehaviorPack.walkBlockFiles(blocksPath, (filePath) => {
            try {
                const content = fs.readFileSync(filePath, "utf-8");
                const cleanedContent = BuildBlocksDefFromBehaviorPack.stripJsonComments(content);
                const blockDef: BlockDefinition = JSON.parse(cleanedContent);
                const description = blockDef["minecraft:block"]?.description;
                const components = blockDef["minecraft:block"]?.components;

                if (!description?.identifier) {
                    return;
                }

                const identifier = description.identifier;
                const rawGeometry = components?.["minecraft:geometry"];
                const materialInstances = components?.["minecraft:material_instances"];

                if (!rawGeometry || !materialInstances) {
                    return;
                }

                const geometryId = typeof rawGeometry === "string" ? rawGeometry : rawGeometry.identifier;
                if (!geometryId) return;

                const isFullBlock = geometryId === "minecraft:geometry.full_block";

                if (isFullBlock) {
                    const faceTextures = BuildBlocksDefFromBehaviorPack.extractPerFaceTextures(materialInstances);
                    if (faceTextures) {
                        const resolvedTextures = BuildBlocksDefFromBehaviorPack.resolvePerFaceTextures(faceTextures, terrainData);
                        blocks[identifier] = {
                            type: "unit",
                            textures: resolvedTextures,
                        };
                    }
                } else {
                    const textureName = BuildBlocksDefFromBehaviorPack.extractTextureNameFromMaterialInstances(materialInstances);
                    if (textureName) {
                        const resolvedTexture = BuildBlocksDefFromBehaviorPack.resolveTextureToPath(textureName, terrainData);
                        blocks[identifier] = {
                            type: "model",
                            geometry: geometryId,
                            texture: resolvedTexture,
                        };
                    }
                }
            } catch (err) {
                console.warn(`Warning: Failed to parse block file ${filePath}: ${err instanceof Error ? err.message : String(err)}`);
            }
        });

        return blocks;
    }
}
