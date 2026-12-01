import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CanvasOverviewContext } from "@/lib/canvas-overview";
import { NodeMarkdown } from "@/components/nodes/node-markdown";

function renderWithOverview(overview: boolean, content: string) {
  return render(
    <CanvasOverviewContext.Provider value={overview}>
      <NodeMarkdown content={content} />
    </CanvasOverviewContext.Provider>,
  );
}

describe("NodeMarkdown overview mode", () => {
  it("shows a plain preview instead of parsing markdown", () => {
    renderWithOverview(true, "**bold** and [link](https://example.com)");
    expect(screen.getByText(/\*\*bold\*\*/, { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders markdown normally outside overview", () => {
    renderWithOverview(false, "**bold**");
    expect(screen.getByText("bold").tagName.toLowerCase()).toBe("strong");
  });
});
