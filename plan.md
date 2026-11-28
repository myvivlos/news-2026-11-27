# Implementation Plan: `news-image-20261127` Runner (`main.ts`)

## Goal Description

Build a single-file, zero-dependency Node 22 TypeScript runner (`main.ts`) at the root of `/home/mika/workspace/vivlos/misc/makefun/entry-news-20261127` that:

1. Resolves `entry.png` beside the module via `import.meta.url` (independent of `process.cwd()`).
2. Reads the file as raw bytes, validates that it is non-empty and at most `1,048,576` bytes (1 MiB), and—only when the bytes begin with the 8-byte PNG signature—validates the `IHDR` chunk so that width and height are within `1..1024` pixels. Non-PNG inputs (such as JPEG) pass through without PNG header checks.
3. Creates the output directory recursively (`process.env.MAKEFUN_OUTPUT_DIR` if non-empty, otherwise `/output`) and writes the bytes unchanged to `<out>/entry.png`.
4. Prints a single deterministic line containing the output path and byte count, exits `0` on success, and lets clear errors propagate on failure.

No extra files, `package.json`, `tsconfig.json`, or test directories will be created in the repository, and `entry.png`, `.makefun/owner.json`, and `LICENSE` will never be modified.

---

## User Review Required

> [!WARNING]
> **`entry.png` (and `LICENSE`) are currently not present in `/home/mika/workspace/vivlos/misc/makefun/entry-news-20261127`.**
>
> Directory inspection shows only `.git/`, `.gitignore`, and `.makefun/owner.json` in the repository root.
> - `main.ts` can still be written and validated against synthetic files in a scratch directory outside the repository.
> - However, the required verification commands against the real `entry.png` (`MAKEFUN_OUTPUT_DIR=out1 node --experimental-strip-types main.ts`, `sha256sum entry.png out1/entry.png out2/entry.png`, `stat`, and `file`) will fail with `ENOENT` unless `entry.png` is present at the repository root before execution.

> [!NOTE]
> **Local Node.js version**: The local runtime is `v24.22.1` (which accepts `node --experimental-strip-types`). To guarantee full compatibility with Node 22's built-in type stripping in the competition container, `main.ts` will use only erasable TypeScript type annotations and standard `node:*` built-in ESM imports (no `enum`, `namespace`, parameter properties, or non-erasable syntax).

---

## Open Questions

> [!IMPORTANT]
> Please confirm before execution:
> 1. **Missing `entry.png`**: Will you place `entry.png` in `/home/mika/workspace/vivlos/misc/makefun/entry-news-20261127` before I execute this plan, or should I proceed with writing `main.ts` and verify using synthetic images in an external scratch directory until `entry.png` is added?
> 2. **Verification artifacts (`out1`, `out2`)**: `.gitignore` currently lists only `out/` and `node_modules/`. After running the verification commands and reporting their exact output, should I remove `out1` and `out2` so the repository contains no extra directories, or leave them in place?

---

## Proposed Changes

### Entry Runner

Add a single TypeScript file at the repository root using only Node standard library modules (`node:fs`, `node:path`, `node:url`).

#### [NEW] [main.ts](file:///home/mika/workspace/vivlos/misc/makefun/entry-news-20261127/main.ts)

Key design details:
- **Named constants**: `ENTRY_FILENAME`, `DEFAULT_OUTPUT_DIR`, `MAX_BYTES` (`1_048_576`), `MAX_DIMENSION` (`1024`), `PNG_SIGNATURE` (`89 50 4E 47 0D 0A 1A 0A`), `PNG_IHDR_DATA_LENGTH` (`13`), and `PNG_MIN_IHDR_BYTES` (`33`, covering 8-byte signature + 4-byte length + 4-byte `"IHDR"` + 13-byte IHDR data + 4-byte CRC).
- **Helper `validatePngHeader(bytes: Buffer): void`**:
  - Returns immediately if `bytes` does not start with `PNG_SIGNATURE` (allowing JPEG or other non-PNG payloads).
  - Throws a descriptive error if the PNG header is truncated (`< 33` bytes) or does not begin with a 13-byte `IHDR` chunk at offset 8.
  - Reads big-endian uint32 `width` (offset 16) and `height` (offset 20), throwing specific errors if dimensions are `0` or exceed `1024` pixels (explicitly naming width vs. height).
- **`main(): void`**:
  - Resolves `entry.png` via `fileURLToPath(new URL(ENTRY_FILENAME, import.meta.url))` (never `process.cwd()`).
  - Reads the file, checks `bytes.length === 0` and `bytes.length > MAX_BYTES` (throwing a clear error naming the 1,048,576-byte limit), and calls `validatePngHeader(bytes)`.
  - Uses `process.env.MAKEFUN_OUTPUT_DIR || DEFAULT_OUTPUT_DIR`, runs `mkdirSync(outputDir, { recursive: true })`, writes the raw `Buffer` unchanged to `<out>/entry.png`, and logs `<outputPath> (<byteCount> bytes)`.

```ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ENTRY_FILENAME = "entry.png";
const DEFAULT_OUTPUT_DIR = "/output";
const MAX_BYTES = 1_048_576;
const MAX_DIMENSION = 1024;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_IHDR_DATA_LENGTH = 13;
const PNG_MIN_IHDR_BYTES = 33;

function validatePngHeader(bytes: Buffer): void {
  if (
    bytes.length < PNG_SIGNATURE.length ||
    !bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
  ) {
    return;
  }

  if (bytes.length < PNG_MIN_IHDR_BYTES) {
    throw new Error(
      `PNG header truncated: got ${bytes.length} bytes, need at least ${PNG_MIN_IHDR_BYTES} bytes for IHDR`,
    );
  }

  const ihdrLength = bytes.readUInt32BE(8);
  const chunkType = bytes.subarray(12, 16).toString("ascii");
  if (ihdrLength !== PNG_IHDR_DATA_LENGTH || chunkType !== "IHDR") {
    throw new Error(
      `Invalid PNG IHDR chunk: got type "${chunkType}" with length ${ihdrLength}`,
    );
  }

  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);

  if (width === 0 || height === 0) {
    throw new Error(
      `Invalid PNG IHDR dimensions: ${width}x${height} (must be at least 1x1)`,
    );
  }

  if (width > MAX_DIMENSION) {
    throw new Error(
      `PNG width exceeds ${MAX_DIMENSION}px limit: got ${width}px`,
    );
  }

  if (height > MAX_DIMENSION) {
    throw new Error(
      `PNG height exceeds ${MAX_DIMENSION}px limit: got ${height}px`,
    );
  }
}

function main(): void {
  const sourcePath = fileURLToPath(new URL(ENTRY_FILENAME, import.meta.url));
  const bytes = readFileSync(sourcePath);

  if (bytes.length === 0) {
    throw new Error("Entry image is empty (0 bytes)");
  }

  if (bytes.length > MAX_BYTES) {
    throw new Error(
      `Entry image exceeds ${MAX_BYTES}-byte limit: got ${bytes.length} bytes`,
    );
  }

  validatePngHeader(bytes);

  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || DEFAULT_OUTPUT_DIR;
  mkdirSync(outputDir, { recursive: true });

  const outputPath = join(outputDir, ENTRY_FILENAME);
  writeFileSync(outputPath, bytes);

  console.log(`${outputPath} (${bytes.length} bytes)`);
}

main();
```

---

## Verification Plan

All verification runs without invoking `git` and without touching `entry.png`, `.makefun/owner.json`, or `LICENSE`.

### Automated Checks Against Real `entry.png`

Once `entry.png` is present at the repository root, run the exact commands requested:

```sh
rm -rf out1 out2
MAKEFUN_OUTPUT_DIR=out1 node --experimental-strip-types main.ts
MAKEFUN_OUTPUT_DIR=out2 node --experimental-strip-types main.ts
sha256sum entry.png out1/entry.png out2/entry.png
stat -c '%s %n' out1/entry.png
file out1/entry.png
```

Expected results:
- Both runs exit `0` and print one deterministic line (`out1/entry.png (<N> bytes)` and `out2/entry.png (<N> bytes)`).
- All three SHA-256 hashes match identically.
- `stat` size matches `entry.png` and is `<= 1048576`.
- `file` reports a `1024 x 1024` PNG image.
- Also run `main.ts` from a different working directory (e.g., `cd /tmp && MAKEFUN_OUTPUT_DIR=... node --experimental-strip-types /home/mika/workspace/vivlos/misc/makefun/entry-news-20261127/main.ts`) to confirm `import.meta.url` resolution does not depend on `process.cwd()`.

### Failure & Edge-Case Checks in External Scratch Directory

Copy `main.ts` into a scratch directory outside the repository (`/home/mika/.gemini/antigravity-cli/brain/ed21759e-d8d1-4ab4-8053-d24bea8a471f/scratch/verify`) and run it against synthetic `entry.png` files placed alongside the copy:

1. **Oversized byte length** (`1,048,577` bytes): confirm non-zero exit and error naming the `1048576`-byte limit.
2. **Truncated PNG** (PNG signature + 4 trailing bytes): confirm non-zero exit and error naming truncated PNG / IHDR header.
3. **Oversized PNG width** (valid IHDR with `width=1025, height=1024`): confirm non-zero exit and error naming the `1024px` width limit.
4. **Oversized PNG height** (valid IHDR with `width=1024, height=1025`): confirm non-zero exit and error naming the `1024px` height limit.
5. **Non-PNG (JPEG bytes)**: confirm exit `0` and byte-identical copy without triggering PNG header validation.

### Cleanup

- Remove the temporary scratch test directory after capturing outputs.
- Based on your preference in Open Question #2, remove or keep `out1` and `out2` in the repository root.
