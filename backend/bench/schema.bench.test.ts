import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { writeBench } from "./report";

describe("schema index coverage", () => {
  it("counts declared indexes on hot tables", () => {
    const file = readFileSync(path.resolve(process.cwd(), "src", "db", "schema.ts"), "utf8");
    const indexDefinitions = (file.match(/\b(uniqueIndex|index)\(/g) ?? []).length;
    const tables = (file.match(/pgTable\(/g) ?? []).length;
    const hasNodesCompositeIndex = /nodes[\s\S]{0,400}?index\([^)]*canvas/i.test(file);
    const hasCanvasUserIndex = /canvases[\s\S]{0,300}?index\([^)]*user/i.test(file);

    writeBench("schema", {
      tables,
      indexDefinitions,
      hasNodesCompositeIndex,
      hasCanvasUserIndex,
    });
    expect(tables).toBeGreaterThan(0);
  });
});
