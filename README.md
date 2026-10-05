# tl-silverpack

A **Silverpack** is a collection of files which define block and entity assets for Gamemode One's Camera Add-on. It follows a similar format to a vanilla resource pack, but reduced to what the Camera Add-on supports.

This tool allows you to convert a Minecraft Resource Pack into a Silverpack. It also lets you compile the Silverpack into a format that can be used in-game.

## Silverpack Format

### Structure

```
silverpack/
├── definitions/
│   ├── blocks.json     # Block definitions (Custom JSON format)
│   └── entities.json   # Entity definitions (Custom JSON format)
├── models/             # Geometry files (Minecraft JSON format)
├── textures/           # Texture files (PNG, TGA, JSON)
└── images/             # Image assets (PNG)
```

### definitions/blocks.json

[ TODO ]

### definitions/entities.json

[ TODO ]

## Usage

### Step 0: Install Dependencies

Before using the tool, install the dependencies:

```bash
npm install
```

### Step 1: Create a Silverpack from a Resource Pack

Convert your Minecraft resource pack into a Silverpack.

```bash
npm run create-from-resource-pack <resource-pack-path> <output-path>
```

**Arguments:**

- `resource-pack-path`: Path to your Minecraft resource pack
- `output-path`: Directory where the Silverpack will be created

**Example:**

```bash
npm run create-from-resource-pack "./my_resource_pack" "./output/silverpack"
```

### Step 2: Adjust Silverpack Definitions

[TODO]

### Step 3: Compile Your Silverpack

Compile a Silverpack into a single `.mcfunction` file that can be shipped with your Minecraft add-on.

This command also lets you merge multiple Silverpacks into a single `.mcfunction` file. Most developers will not have a use for this feature. However, if you want multiple Silverpacks, you can specify them in order of precedence. Later packs will override earlier packs.

```bash
npm run convert-to-mcfunction <silverpackPath> [silverpackPath2] ... [silverpackPathN] <outputPath>
```

**Arguments:**

- `silverpackPath`: Path(s) to silverpack directory/directories
- `outputPath`: Output file path (`.mcfunction`) or directory (will create `output.mcfunction`)

**Example:**

```bash
npm run convert-to-mcfunction "./output/silverpack" "./output/blobs.mcfunction"
```

Or specify a directory:

```bash
npm run convert-to-mcfunction "./output/silverpack" "./output/"
```

### Step 4: Add the `.mcfunction` to Your Add-on

This function needs to be called every time your behavior pack is loaded. It will register the contents of your Silverpack with the Camera Add-on.

---

## Internal Developers Only

If you are working on the Camera Add-on itself, you should use `convert-to-blobs` rather than `convert-to-mcfunction`. This will generate JavaScript blob files that can be imported into the Camera Add-on's codebase.

```bash
npm run convert-to-blobs <silverpackPath> [silverpackPath2] ... [silverpackPathN] <outputPath>
```

**Arguments:**

- `silverpackPath`: Path(s) to silverpack directory/directories
    - Note: Later packs take precedence over earlier packs.
- `outputPath`: Directory where blob files will be generated

**Example:**

```bash
npm run convert-to-blobs "./output/silverpack" "./output/blobs"
```
