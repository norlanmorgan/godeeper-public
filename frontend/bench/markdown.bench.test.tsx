import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { NodeMarkdown } from "@/components/nodes/node-markdown";
import { median, round, writeBench } from "./report";

const BODY = `## Bench Markdown

This paragraph contains **bold**, *italic*, inline \`code\`, and a [link](https://example.com).

- first item
- second item
- third item

\`\`\`ts
const value = 42;
\`\`\`

${"Long paragraph for parsing cost. ".repeat(60)}`;

afterEach(() => cleanup());

describe("markdown render benchmark", () => {
  it("measures initial render and repeated rerender cost", () => {
    const firstSamples: number[] = [];
    const rerenderSamples: number[] = [];

    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      const view = render(<NodeMarkdown content={BODY} />);
      firstSamples.push(performance.now() - start);

      const rerenderStart = performance.now();
      for (let j = 0; j < 20; j++) view.rerender(<NodeMarkdown content={BODY} />);
      rerenderSamples.push(performance.now() - rerenderStart);
      view.unmount();
    }

    writeBench("markdown", {
      chars: BODY.length,
      firstRenderMsMedian: round(median(firstSamples), 2),
      rerender20MsMedian: round(median(rerenderSamples), 2),
    });
    expect(BODY.length).toBeGreaterThan(500);
  });
});
