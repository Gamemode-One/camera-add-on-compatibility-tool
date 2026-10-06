# Usage Guide

## Installation

Before using the tool, install the dependencies:

```bash
npm install
```

## Step 1: Convert Your Resource Pack into a Silverpack

To begin, you need to convert your Minecraft resource pack into a Silverpack. This can be done using extracts the relevant block and entity assets that are supported by the Camera Add-on.

```bash
npm run convert-resource-pack <resource-pack-path> <output-path>
```

**Arguments:**

- `resource-pack-path`: Path to your Minecraft resource pack
- `output-path`: Directory where the Silverpack will be created

**Example:**

```bash
npm run convert-resource-pack "./my_resource_pack" "./output/silverpack"
```

## Step 2: Adjust Silverpack Definitions

In the previous step, the tool generated a Silverpack based on your resource pack. However, manual adjustments may still be necessary. It generates the definitions based on the "default" texture and geometry of an entity or block. If your resource pack has multiple variants for a block or entity (changes based on the block state or entity properties), you will need to manually edit the `definitions/blocks.json` and `definitions/entities.json` files in your Silverpack.

You can reference the [Format Guide](docs/format.md) for detailed information on how to structure these definition files.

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
