import type { GoDeeperFlowNode } from "@/lib/types";

/**
 * 源节点是不可变对象：内容或坐标变化时会换成新对象。
 * 用 WeakMap 以源节点为键复用上一次投影结果，未变化的节点就能保持
 * React Flow 需要的对象身份（以及它测得的 measured 尺寸）。
 */
const projectionCache = new WeakMap<GoDeeperFlowNode, GoDeeperFlowNode>();

function projectNode(
  node: GoDeeperFlowNode,
  className: string,
  selected: boolean,
): GoDeeperFlowNode {
  const cached = projectionCache.get(node);
  if (cached && cached.className === className && cached.selected === selected) return cached;
  const next: GoDeeperFlowNode = {
    ...node,
    className,
    selected,
    ...(cached?.measured ? { measured: cached.measured } : {}),
  };
  projectionCache.set(node, next);
  return next;
}

export interface FlowNodesInput {
  nodes: GoDeeperFlowNode[];
  groupFrames: GoDeeperFlowNode[];
  socraticActive: boolean;
  socraticNodes: GoDeeperFlowNode[];
  filteredNodeIds: Set<string> | null;
  selectedNodeIds: string[];
  focusNodeId: string | null;
  focusMode: boolean;
  focusPath: Set<string>;
}

/**
 * 画布节点投影：把 store 里的节点转成 React Flow 需要的 nodes。
 * 这里保持纯函数，便于基准测试直接量化身份复用与重建成本。
 */
export function buildFlowNodes(input: FlowNodesInput): GoDeeperFlowNode[] {
  const {
    nodes,
    groupFrames,
    socraticActive,
    socraticNodes,
    filteredNodeIds,
    selectedNodeIds,
    focusNodeId,
    focusMode,
    focusPath,
  } = input;

  if (socraticActive) {
    return socraticNodes.map((node) =>
      projectNode(node, `${node.className ?? ""} socratic-session-node`.trim(), false),
    );
  }

  const selected = new Set(selectedNodeIds);
  return [
    ...groupFrames,
    ...nodes.map((node) => {
      const isFiltered = filteredNodeIds && !filteredNodeIds.has(node.id);
      const isMultiSelected = selectedNodeIds.length > 1 && selected.has(node.id);
      const isFocused = focusNodeId === node.id;
      const isFocusDimmed = focusMode && !focusPath.has(node.id);
      let className = node.className ?? "";
      if (isFiltered || isFocusDimmed) className = `${className} flow-node-dimmed`.trim();
      if (isMultiSelected) className = `${className} flow-node-multi-selected`.trim();
      if (isFocused) className = `${className} flow-node-focused`.trim();
      return projectNode(node, className, selected.has(node.id));
    }),
  ];
}
