import { describe, expect, it, vi } from "vitest";

const recorder = vi.hoisted(() => ({
  insert: 0,
  delete: 0,
  values: 0,
  onConflict: 0,
  where: 0,
}));

vi.mock("../src/db", () => {
  const chain = () => {
    const object: Record<string, unknown> = {};
    object.values = () => {
      recorder.values++;
      return object;
    };
    object.onConflictDoUpdate = () => {
      recorder.onConflict++;
      return object;
    };
    object.where = () => {
      recorder.where++;
      return Promise.resolve([]);
    };
    object.returning = () => Promise.resolve([]);
    object.then = (resolve: (value: unknown) => unknown) => Promise.resolve([]).then(resolve);
    return object;
  };
  return {
    db: {
      insert: () => {
        recorder.insert++;
        return chain();
      },
      delete: () => {
        recorder.delete++;
        return chain();
      },
    },
  };
});

import { syncNodes } from "../src/services/node.service";
import { writeBench } from "./report";

function reset() {
  recorder.insert = 0;
  recorder.delete = 0;
  recorder.values = 0;
  recorder.onConflict = 0;
  recorder.where = 0;
}

describe("node sync query count", () => {
  it("counts statements for delta and replace saves", async () => {
    const upserts = Array.from({ length: 100 }, (_, index) => ({
      id: `bench-node-${index}`,
      kind: "text",
      title: `node ${index}`,
      body: "body",
    }));

    reset();
    await syncNodes("canvas-id", "user-id", upserts, [], false);
    const delta = { ...recorder };

    reset();
    await syncNodes("canvas-id", "user-id", upserts, [], true);
    const replace = { ...recorder };

    writeBench("query-count", {
      upserts: upserts.length,
      delta,
      replace,
      totalStatementsDelta: delta.insert + delta.delete,
      totalStatementsReplace: replace.insert + replace.delete,
    });
    expect(delta.insert).toBeGreaterThan(0);
  });
});
