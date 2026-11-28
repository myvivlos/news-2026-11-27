import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ENTRY_FILENAME = "entry.png";
const ENTRY_VERSION = "27 November 2026 front page";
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

function report(version: string, outputPath: string, size: number): void {
  console.log(`make.fun news-image ${version} · ${outputPath} · ${size} bytes`);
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

  report(ENTRY_VERSION, outputPath, bytes.length);
}

main();
