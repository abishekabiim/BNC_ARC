/**
 * Public barrel for the BNC ARC DSL Compiler module (Phase 3).
 *
 * All downstream consumers should import from this file rather than
 * from individual sub-modules, except when importing types only.
 *
 * Module structure:
 *   expressions.ts       — extractIdentifiers, evaluateExpression
 *   tokenizer.ts         — tokenize, Token, TokenKind
 *   ast.ts               — Program, Stmt, Expr (AST node types)
 *   parser.ts            — parse (tokens → AST)
 *   ir.ts                — IRProgram, IRValue, IROpKind (IR node types)
 *   lower.ts             — lower (AST → IR)
 *   template-engine.ts   — renderTemplate, extractPlaceholders, validatePlaceholders
 *   validators/constraint.ts — validateConstraintExpression, evaluateConstraint
 */

// ── Expression utilities ──────────────────────────────────────────────────────
export { extractIdentifiers, evaluateExpression } from './expressions';
export type { ParamValues, EvalResult, EvalError, EvalOutcome } from './expressions';

// ── Tokenizer ─────────────────────────────────────────────────────────────────
export { tokenize } from './tokenizer';
export type { Token, TokenKind, TokenizeError, TokenizeResult } from './tokenizer';

// ── AST types ─────────────────────────────────────────────────────────────────
export type {
  Program, Stmt, Expr,
  AssignStmt, ExprStmt,
  NumberLit, StringLit, Identifier, CallExpr, MemberExpr, ArrayLit, ObjectLit,
  SourceLocation,
} from './ast';
export { walkExpr, collectRefs } from './ast';

// ── Parser ────────────────────────────────────────────────────────────────────
export { parse } from './parser';
export type { ParseError, ParseResult } from './parser';

// ── IR types ──────────────────────────────────────────────────────────────────
export type {
  IRValue, IRPrimitive,
  IRNumberNode, IRStringNode, IRBoolNode, IRRefNode, IRArrayNode, IRObjectNode,
  IROpNode, IROpKind,
  IRBinding, IRParamDef, IRProgram,
} from './ir';
export { irNumber, irString, irBool, irRef, irArray, irObject, irOp, OP_KIND_MAP } from './ir';

// ── Lowering pass ─────────────────────────────────────────────────────────────
export { lower } from './lower';
export type { LowerError, LowerResult } from './lower';

// ── Template engine ───────────────────────────────────────────────────────────
export { renderTemplate, extractPlaceholders, validatePlaceholders } from './template-engine';
export type { RenderResult, RenderError, PlaceholderValidationError } from './template-engine';

// ── Constraint validator ──────────────────────────────────────────────────────
export {
  validateConstraintExpression,
  validateConstraintExpressions,
  evaluateConstraint,
  findViolatedConstraints,
} from './validators/constraint';
export type {
  ConstraintValidationError,
  ConstraintValidationResult,
} from './validators/constraint';

// ── Convenience: compile DSL source to IR in one call ────────────────────────
import { tokenize as _tokenize } from './tokenizer';
import { parse as _parse } from './parser';
import { lower as _lower } from './lower';
import type { IRProgram } from './ir';

export interface CompileResult {
  readonly ok: boolean;
  readonly program: IRProgram;
  readonly errors: ReadonlyArray<{ message: string; line?: number; col?: number }>;
}

/**
 * Compile a BNC ARC DSL source string to an `IRProgram` in one call.
 *
 * Runs: tokenize → parse → lower
 * Returns errors from all stages merged together.
 */
export function compileDsl(source: string): CompileResult {
  const tokResult = _tokenize(source);
  const tokErrors = tokResult.ok ? [] : tokResult.errors.map(e => ({ message: e.error, line: e.line, col: e.col }));

  const parseResult = _parse(tokResult.tokens);
  const parseErrors = parseResult.errors.map(e => ({ message: e.message, line: e.line, col: e.col }));

  const lowerResult = _lower(parseResult.program);
  const lowerErrors = lowerResult.errors.map(e => ({ message: e.message, line: e.line, col: e.col }));

  const allErrors = [...tokErrors, ...parseErrors, ...lowerErrors];

  return {
    ok: allErrors.length === 0,
    program: lowerResult.program,
    errors: allErrors,
  };
}
