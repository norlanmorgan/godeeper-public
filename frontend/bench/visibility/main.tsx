import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlow, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";

declare global {
  interface Window {
    __benchReady?: boolean;
    __benchResult?: Record<string, unknown>;
    __benchStart?: number;
  }
}

function BenchNode({ data }: NodeProps) {
  return <div className="bench-node">{String((data as { label?: string }).label ?? "")}</div>;
}

const nodeTypes = { bench: BenchNode };

function App() {
  const params = new URLSearchParams(window.location.search);
  const visible = params.get("visible") === "1";
  const count = Number(params.get("count") ?? 1000);
  const [ready, setReady] = useState(false);

  const nodes = useMemo(
    () =>
      Array.from({ length: count }, (_, index) => ({
        id: `n-${index}`,
        type: "bench",
        position: { x: (index % 40) * 400, y: Math.floor(index / 40) * 300 },
        data: { label: `Node ${index}` },
      })),
    [count],
  );

  useEffect(() => {
    if (!ready) return;
    const frame = requestAnimationFrame(() => {
      const domNodes = document.querySelectorAll(".react-flow__node").length;
      window.__benchResult = {
        visible,
        count,
        domNodes,
        initMs: performance.now() - (window.__benchStart ?? 0),
        heap: (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory
          ?.usedJSHeapSize,
      };
      window.__benchReady = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, visible, count]);

  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <ReactFlow
        nodes={nodes}
        edges={[]}
        nodeTypes={nodeTypes}
        onlyRenderVisibleElements={visible}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        fitView={false}
        minZoom={0.1}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
        onInit={() => setReady(true)}
      />
    </div>
  );
}

window.__benchStart = performance.now();
createRoot(document.getElementById("root")!).render(<App />);
