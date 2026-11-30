import { describe, expect, it } from "vitest";
import { createSSEParser } from "@/lib/sse";

describe("createSSEParser", () => {
  it("handles frames split across chunks", () => {
    const events: string[] = [];
    const parse = createSSEParser((data) => events.push(data));
    parse('data: {"type":"delta","text":"he');
    parse('llo"}\n\n');
    expect(events).toEqual(['{"type":"delta","text":"hello"}']);
  });

  it("joins multiline data and normalizes CRLF", () => {
    const events: string[] = [];
    const parse = createSSEParser((data) => events.push(data));
    parse("data: line-1\r\ndata: line-2\r\n\r\n");
    expect(events).toEqual(["line-1\nline-2"]);
  });

  it("ignores comment and empty frames", () => {
    const events: string[] = [];
    const parse = createSSEParser((data) => events.push(data));
    parse(": heartbeat\n\n");
    parse("data: ok\n\n");
    expect(events).toEqual(["ok"]);
  });
});
