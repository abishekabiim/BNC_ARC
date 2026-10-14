/**
 * BNC ARC DSL → IR lowering pass.
 *
 * Converts the AST produced by `src/dsl/parser.ts` into the IR defined in
 * `src/dsl/ir.ts`. The lowering pass:
 *
 * 1. Translates every `CallExpr` whose callee is a known DSL primitive into
 *    a typed `IROpNode` with the canonical `IROpKind`.
 * 2. Hoists `Param.number(label, default, min?, max?, step?)` declarations
 *    into `IRProgram.params` for UI consumption.
 * 3. Records all bindings in source order in `IRProgram.bindings`.
 * 4. Identifies the final shape expression (last non-comment statement).
 *
 * Unknown function calls produce `IROpNode` with `op: 'unknown'` so the
 * runtime can handle them without the compiler crashing.
 */

import type { Program, Stmt, Expr } from './ast';
import {
  IRValue, IRBinding, IRParamDef, IRProgram, IROpNode,
  IROpKind, OP_KIND_MAP,
  irNumber, irString, irRef, irArray, irObject, irOp,
} from './ir';

export interface LowerError {
  readonly message: string;
  readonly line?: number;
  readonly col?: number;
}

export interface LowerResult {
  readonly ok: boolean;
  readonly program: IRProgram;
  readonly errors: readonly LowerError[];
}

// ─── Lowering context ─────────────────────────────────────────────────────────

class Lowerer {
  readonly errors: LowerError[] = [];
  readonly bindings: IRBinding[] = [];
  readonly params: IRParamDef[] = [];
  readonly sketchCalls: IROpNode[] = [];
  /** Names bound so far — used to detect forward references (informational). */
  private readonly defined = new Set<string>();

  lowerProgram(ast: Program): IRProgram {
    let lastValue: IRValue | null = null;

    for (const stmt of ast.stmts) {
      if (stmt.kind === 'assign') {
        this.inAssignment = true;
        const value = this.lowerExpr(stmt.value);
        this.inAssignment = false;
        this.bindings.push({ name: stmt.name, value });
        this.defined.add(stmt.name);
        lastValue = irRef(stmt.name);
      } else {
        // ExprStmt — could be a method call (sk.line) or the final expression
        const value = this.lowerExpr(stmt.expr);
        // Collect sketch method calls so the kernel can find them (they are not in bindings)
        if (value.type === 'op' && value.op === 'sketch_method') {
          this.sketchCalls.push(value);
        }
        lastValue = value;
      }
    }

    return { bindings: this.bindings, params: this.params, finalValue: lastValue, sketchCalls: this.sketchCalls };
  }

  private lowerExpr(expr: Expr): IRValue {
    switch (expr.kind) {
      case 'number': return irNumber(expr.value);
      case 'string': return irString(expr.value);
      case 'ident':  return irRef(expr.name);

      case 'array':
        return irArray(expr.elements.map(e => this.lowerExpr(e)));

      case 'object': {
        const props: Record<string, IRValue> = {};
        for (const { key, value } of expr.entries) {
          props[key] = this.lowerExpr(value);
        }
        return irObject(props);
      }

      case 'member':
        // `obj.property` — the object is always an IRRef; property access left for runtime
        return irOp('unknown', `${expr.object.kind === 'ident' ? expr.object.name : '?'}.${expr.property}`, [
          this.lowerExpr(expr.object),
        ]);

      case 'call':
        return this.lowerCall(expr.callee, expr.args.map(a => this.lowerExpr(a)));
    }
  }

  private inAssignment = false;

  private lowerCall(callee: Expr, args: IRValue[]): IRValue {
    // `Param.number("Label", default, min?, max?, step?)`
    if (callee.kind === 'member' && callee.object.kind === 'ident'
      && callee.object.name === 'Param' && callee.property === 'number') {
      if (!this.inAssignment) {
        this.errors.push({ message: `Param.number(...) must be assigned to a variable (e.g. W = Param.number(...)); bare call produces an unnamed param` });
      }
      return this.lowerParamNumber(args);
    }

    // Method call on a sketch object: `sk.line(...)`, `sk.arc(...)`, etc.
    if (callee.kind === 'member') {
      const obj = this.lowerExpr(callee.object);
      return irOp('sketch_method', callee.property, [obj, ...args]);
    }

    // Named function call
    if (callee.kind === 'ident') {
      const name = callee.name;
      const op: IROpKind = OP_KIND_MAP[name] ?? 'unknown';
      return irOp(op, name, args);
    }

    // Computed callee (edge case)
    const calleeVal = this.lowerExpr(callee);
    return irOp('unknown', 'computed', [calleeVal, ...args]);
  }

  private lowerParamNumber(args: IRValue[]): IRValue {
    // Expected: label(string), default(number), min?(number), max?(number), step?(number)
    const labelArg = args[0];
    const defArg   = args[1];
    const minArg   = args[2];
    const maxArg   = args[3];
    const stepArg  = args[4];

    const label   = labelArg?.type === 'string' ? labelArg.value : 'Param';
    const def     = defArg?.type === 'number' ? defArg.value : 0;
    const min     = minArg?.type === 'number' ? minArg.value : undefined;
    const max     = maxArg?.type === 'number' ? maxArg.value : undefined;
    const step    = stepArg?.type === 'number' ? stepArg.value : undefined;

    if (labelArg?.type !== 'string') {
      this.errors.push({ message: `Param.number first argument must be a string label` });
    }
    if (defArg?.type !== 'number') {
      this.errors.push({ message: `Param.number second argument must be a number default` });
    }

    const paramDef: IRParamDef = { name: '', label, default: def, min, max, step };
    // The name will be filled in by the caller once we know the binding name.
    // We return an op node; the binding step patches the param name.
    this.params.push(paramDef);
    return irOp('unknown', 'Param.number', args);
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Lower a parsed AST `Program` to an `IRProgram`.
 *
 * @param ast  The program produced by `parse()`.
 * @returns    `LowerResult` with `ok`, `program`, and `errors`.
 */
export function lower(ast: Program): LowerResult {
  const lowerer = new Lowerer();
  const program = lowerer.lowerProgram(ast);

  // Back-fill param names from bindings
  let paramIdx = 0;
  for (const binding of program.bindings) {
    if (binding.value.type === 'op' && binding.value.srcName === 'Param.number') {
      const pd = lowerer.params[paramIdx];
      if (pd) {
        // Mutate the name in the mutable copy
        (pd as { name: string }).name = binding.name;
        paramIdx++;
      }
    }
  }

  return {
    ok: lowerer.errors.length === 0,
    program,
    errors: lowerer.errors,
  };
}
