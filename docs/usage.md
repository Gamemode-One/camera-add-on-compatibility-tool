# Usage Guide

## Installation

Before using the tool, install the dependencies:

```bash
npm install
```

## Step 1: Convert Your Minecraft Pack into a Silverpack

To begin, convert your Minecraft resource pack (and optionally a behavior pack) into a Silverpack. The `convert-minecraft-pack` script extracts the relevant block and entity assets that are supported by the Camera Add-on. If you provide a behavior pack, it will extract block definitions from it, otherwise block definitions will be extracted from the resource pack. This will not do all the work for you, but it will give you a good starting point.

```bash
npm run convert-minecraft-pack <resource-pack-path> [behavior-pack-path] <output-path>
```

**Arguments:**

- `resource-pack-path`: Path to your Minecraft resource pack
- `behavior-pack-path`: (Optional) Path to your Minecraft behavior pack
- `output-path`: Directory where the Silverpack will be created

**Examples:**

With resource pack only:

```bash
npm run convert-minecraft-pack "./my_resource_pack" "./output/silverpack"
```

With both resource pack and behavior pack:

```bash
npm run convert-minecraft-pack "./my_resource_pack" "./my_behavior_pack" "./output/silverpack"
```

## Step 2: Manually Adjust Silverpack 

In the previous step, the tool generated a Silverpack based on your resource pack and behavior pack. However, manual adjustments may still be necessary. When converting from a resource pack, it generates definitions based on the "default" texture and geometry of an entity. When converting from a behavior pack, it extracts blocks from the `minecraft:geometry` and `minecraft:material_instances` components. 

If a block or entity has variants (visual changes based on state or properties), you will need to manually define them in `definitions/blocks.json` and `definitions/entities.json` files in your Silverpack. You will also need to manually copy the assets used by the variants into the Silverpack.

You can reference the [Format Guide](docs/format.md) for detailed information on how to structure these definition files.

You may also need to adjust the pose of your entity models. Because animations are not supported, entities will appear in their default pose, which may appear awkward

## Step 3: Compile Your Silverpack to an `.mcfunction` File

Compile your Silverpack into a single `.mcfunction` file that can be shipped with your Minecraft add-on.

```bash
npm run compile-to-mcfunction <silverpackPath> <outputPath>
```

**Arguments:**

- `silverpackPath`: Path to silverpack directory
- `outputPath`: Output file path (`.mcfunction`) or directory (will create `output.mcfunction`)

**Example:**

```bash
npm run compile-to-mcfunction "./output/silverpack" "./output/blobs.mcfunction"
```

Or specify a directory:

```bash
npm run compile-to-mcfunction "./output/silverpack" "./output/"
```

## Step 4: Add the `.mcfunction` to Your Add-on

The compiled function needs to be called every time your behavior pack is loaded. It will register the contents of your Silverpack with the Camera Add-on.

## Step 5: Test and Refine your Silverpack

Test your add-on in Minecraft to ensure that all blocks and entities are rendered correctly. If you encounter any issues, refer back to the Silverpack format guide and adjust your assets and definitions as necessary. Repeat the compilation steps until your Silverpack is complete and your entities and blocks are rendered correctly in-game.

### Debugging Commands

Use these in-game commands to verify your silverpack:

- `/gm1_ape:silverpack.log <type> <identifier>` — Log raw JSON of a silverpack element
  - e.g. `/gm1_ape:silverpack.log blocks minecraft:stone`
- `/gm1_ape:silverpack.debug <type> <identifier>` — Debug a block or entity registered in silverpack 
  - e.g. `/gm1_ape:silverpack.debug block minecraft:stone`

---

## Alternative: Compile Your Silverpack to JavaScript Blob Files

> [!NOTE]
> This feature is used for internal development only

If you are working on the Camera Add-on itself, you should use `compile-to-blobs` rather than `compile-to-mcfunction`. This will generate JavaScript blob files that can be imported into the Camera Add-on's codebase.

```bash
npm run compile-to-blobs <silverpackPath> [silverpackPath2] ... [silverpackPathN] <outputPath>
```

**Arguments:**

- `silverpackPath`: Path(s) to silverpack directory/directories
    - Note: Later packs take precedence over earlier packs.
- `outputPath`: Directory where blob files will be generated

**Example:**

```bash
npm run compile-to-blobs "./output/silverpack" "./output/blobs"
```
