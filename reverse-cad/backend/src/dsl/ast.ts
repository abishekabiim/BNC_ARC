/**
 * BNC ARC DSL Abstract Syntax Tree (AST) node types.
 *
 * Produced by `src/dsl/parser.ts`. Consumed by `src/dsl/lower.ts`
 * (lowering to IR) and analysis tools.
 */

// ─── Location ─────────────────────────────────────────────────────────────────

export interface SourceLocation {
  readonly offset: number;
  readonly line: number;
  readonly col: number;
}

// ─── Expressions ─────────────────────────────────────────────────────────────

export interface NumberLit {
  readonly kind: 'number';
  readonly value: number;
  readonly loc: SourceLocation;
}

export interface StringLit {
  readonly kind: 'string';
  readonly value: string;
  readonly loc: SourceLocation;
}

export interface Identifier {
  readonly kind: 'ident';
  readonly name: string;
  readonly loc: SourceLocation;
}

/** `callee(args...)` or `obj.method(args...)` */
export interface CallExpr {
  readonly kind: 'call';
  /** Identifier or MemberExpr (for `sk.line(...)` or `Param.number(...)`). */
  readonly callee: Expr;
  readonly args: readonly Expr[];
  readonly loc: SourceLocation;
}

/** `object.property` (property access — the callee of a method call). */
export interface MemberExpr {
  readonly kind: 'member';
  readonly object: Expr;
  readonly property: string;
  readonly loc: SourceLocation;
}

/** `[elem0, elem1, ...]` */
export interface ArrayLit {
  readonly kind: 'array';
  readonly elements: readonly Expr[];
  readonly loc: SourceLocation;
}

/** `{ key: value, ... }` — used for revolve/loft options like `{ angle: 90, axis: "z" }` */
export interface ObjectLit {
  readonly kind: 'object';
  readonly entries: ReadonlyArray<{ readonly key: string; readonly value: Expr }>;
  readonly loc: SourceLocation;
}

export type Expr =
  | NumberLit
  | StringLit
  | Identifier
  | CallExpr
  | MemberExpr
  | ArrayLit
  | ObjectLit;

// ─── Statements ───────────────────────────────────────────────────────────────

/** `name = value` */
export interface AssignStmt {
  readonly kind: 'assign';
  readonly name: string;
  readonly value: Expr;
  readonly loc: SourceLocation;
}

/** Bare expression (last-line shape, method call like `sk.line(...)`) */
export interface ExprStmt {
  readonly kind: 'expr';
  readonly expr: Expr;
  readonly loc: SourceLocation;
}

export type Stmt = AssignStmt | ExprStmt;

// ─── Program ─────────────────────────────────────────────────────────────────

export interface Program {
  readonly stmts: readonly Stmt[];
}

// ─── Visitor helpers ─────────────────────────────────────────────────────────

/** Walk all Expr nodes depth-first, calling `visit` on each. */
export function walkExpr(expr: Expr, visit: (e: Expr) => void): void {
  visit(expr);
  switch (expr.kind) {
    case 'call':
      walkExpr(expr.callee, visit);
      for (const a of expr.args) walkExpr(a, visit);
      break;
    case 'member':
      walkExpr(expr.object, visit);
      break;
    case 'array':
      for (const el of expr.elements) walkExpr(el, visit);
      break;
    case 'object':
      for (const { value } of expr.entries) walkExpr(value, visit);
      break;
    default:
      break;
  }
}

/** Collect all identifier names referenced in an expression. */
export function collectRefs(expr: Expr): Set<string> {
  const refs = new Set<string>();
  walkExpr(expr, (e) => {
    if (e.kind === 'ident') refs.add(e.name);
    if (e.kind === 'member' && e.object.kind === 'ident') refs.add(e.object.name);
  });
  return refs;
}
