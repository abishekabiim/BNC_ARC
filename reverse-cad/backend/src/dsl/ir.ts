/**
 * BNC ARC DSL Intermediate Representation (IR).
 *
 * The IR is a typed, operation-indexed tree produced by `src/dsl/lower.ts`
 * from the parsed AST. It is the contract between Phase 3 (DSL Compiler) and
 * Phase 4 (Geometry Kernel Integration). The OCCT kernel consumes IR nodes
 * directly without re-parsing the source string.
 *
 * Design goals:
 * - Every CAD operation maps to a typed `IROpNode` variant.
 * - Values that the compiler could resolve statically carry their resolved value.
 * - Unresolved references carry `IRRefNode` so the runtime can substitute.
 * - Param declarations are hoisted to `IRProgram.params` for UI binding.
 */

// ─── Primitive value nodes ────────────────────────────────────────────────────

export interface IRNumberNode { readonly type: 'number'; readonly value: number }
export interface IRStringNode { readonly type: 'string'; readonly value: string }
export interface IRBoolNode   { readonly type: 'bool';   readonly value: boolean }
export interface IRRefNode    { readonly type: 'ref';    readonly name: string }
export interface IRArrayNode  { readonly type: 'array';  readonly elements: readonly IRValue[] }
export interface IRObjectNode { readonly type: 'object'; readonly props: Readonly<Record<string, IRValue>> }

export type IRPrimitive = IRNumberNode | IRStringNode | IRBoolNode | IRRefNode | IRArrayNode | IRObjectNode;

// ─── CAD operation node ───────────────────────────────────────────────────────

/** All BNC ARC DSL operations representable in the IR. */
export type IROpKind =
  // Primitives
  | 'box' | 'cylinder' | 'sphere'
  // Sketch operations
  | 'sketch' | 'extrude' | 'revolve' | 'loft' | 'sweep'
  // Boolean operations
  | 'union' | 'subtract' | 'intersect'
  // Non-boolean grouping — bundles shapes into one compound without fusing
  | 'group'
  // Transforms
  | 'translate' | 'rotateX' | 'rotateY' | 'rotateZ'
  // Modifiers
  | 'fillet' | 'chamfer' | 'shell' | 'hole' | 'draft' | 'offset' | 'rib'
  // Color / appearance
  | 'color'
  // Patterns
  | 'circularPattern' | 'linearPattern' | 'mirror'
  // Method call on sketch objects (sk.line, sk.arc, etc.)
  | 'sketch_method'
  // Unknown call — preserved for pass-through
  | 'unknown';

export interface IROpNode {
  readonly type: 'op';
  readonly op: IROpKind;
  /** Name of the function/method as it appeared in source (for unknown ops). */
  readonly srcName: string;
  readonly args: readonly IRValue[];
}

export type IRValue = IRPrimitive | IROpNode;

// ─── Param declaration (hoisted from `Param.number(...)` calls) ───────────────

export interface IRParamDef {
  /** JavaScript identifier name used in the DSL body. */
  readonly name: string;
  /** Human-readable label shown in the UI slider. */
  readonly label: string;
  readonly default: number;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
}

// ─── Binding (a named assignment in the program) ──────────────────────────────

export interface IRBinding {
  /** The name being bound (`name = value`). */
  readonly name: string;
  readonly value: IRValue;
}

// ─── Top-level program ────────────────────────────────────────────────────────

export interface IRProgram {
  /**
   * Ordered list of all assignments in the program.
   * Params that are declared with `Param.number()` appear here as `IRBinding`s
   * whose value is an `IROpNode` with op `'param'`-alike structure, but are
   * ALSO hoisted into `params` for convenience.
   */
  readonly bindings: readonly IRBinding[];
  /**
   * All `Param.number()` declarations, hoisted for UI consumption.
   * Order matches declaration order in the source.
   */
  readonly params: readonly IRParamDef[];
  /**
   * The final shape value — the last non-comment expression in the program.
   * `null` for an empty program (no statements). The geometry kernel must
   * guard against null before attempting to render.
   */
  readonly finalValue: IRValue | null;
  /**
   * All `sketch_method` expression statements from the program, in source order.
   * These are bare calls like `sk.line(...)` that are not assigned to variables.
   * The geometry kernel uses this to reconstruct sketch segment lists.
   * Each node has: op='sketch_method', srcName=methodName, args[0]=IRRefNode(sketchVarName), args[1..]=geomArgs
   */
  readonly sketchCalls: readonly IROpNode[];
}

// ─── IR utilities ─────────────────────────────────────────────────────────────

export function irNumber(v: number): IRNumberNode  { return { type: 'number', value: v }; }
export function irString(v: string): IRStringNode  { return { type: 'string', value: v }; }
export function irBool(v: boolean): IRBoolNode     { return { type: 'bool', value: v }; }
export function irRef(name: string): IRRefNode     { return { type: 'ref', name }; }
export function irArray(elements: IRValue[]): IRArrayNode { return { type: 'array', elements }; }
export function irObject(props: Record<string, IRValue>): IRObjectNode { return { type: 'object', props }; }
export function irOp(op: IROpKind, srcName: string, args: IRValue[]): IROpNode {
  return { type: 'op', op, srcName, args };
}

/** Map from DSL function name to canonical IR op kind. */
export const OP_KIND_MAP: Readonly<Record<string, IROpKind>> = {
  box:             'box',
  cylinder:        'cylinder',
  sphere:          'sphere',
  sketch:          'sketch',
  extrude:         'extrude',
  revolve:         'revolve',
  loft:            'loft',
  sweep:           'sweep',
  union:           'union',
  subtract:        'subtract',
  intersect:       'intersect',
  group:           'group',
  translate:       'translate',
  rotateX:         'rotateX',
  rotateY:         'rotateY',
  rotateZ:         'rotateZ',
  fillet:          'fillet',
  chamfer:         'chamfer',
  shell:           'shell',
  hole:            'hole',
  draft:           'draft',
  offset:          'offset',
  rib:             'rib',
  color:           'color',
  circularPattern: 'circularPattern',
  linearPattern:   'linearPattern',
  mirror:          'mirror',
};
