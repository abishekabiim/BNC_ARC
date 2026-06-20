import type { GenerateResult, LlmProvider } from "./provider";

/**
 * Offline fallback provider — DEV / TEST ONLY.
 *
 * Activated exclusively via:   LLM_PROVIDER=mock npm run dev
 *
 * Returns the same canonical DSL that the system prompt shows Claude as
 * examples, so the geometry pipeline can be exercised without an API key.
 * Templates match the examples in dsl-spec.ts exactly.
 *
 * DO NOT use in production. Set ANTHROPIC_API_KEY instead.
 */
export class MockProvider implements LlmProvider {
  readonly name = "mock" as const;

  async generate(prompt: string, _onProgress?: (msg: string) => void, _imageBase64?: string, _imageMimeType?: string, _referenceImages?: import("./provider").ReferenceImage[], _skipGenerators?: boolean): Promise<GenerateResult> {
    const code = pickTemplate(prompt.toLowerCase());
    return { code, model: "mock-templates-v2", provider: "mock", attempts: 1 };
  }
}

function pickTemplate(p: string): string {
  if (/\b(mug|cup|coffee|tea)\b/.test(p)) return TEMPLATES.mug;
  if (/\bcar\b/.test(p))                   return TEMPLATES.car;
  if (/\btable\b/.test(p))                 return TEMPLATES.table;
  if (/\blaptop\b/.test(p))                return TEMPLATES.laptop;
  if (/\bgear\b/.test(p))                  return TEMPLATES.gear;
  if (/\b(bowl)\b/.test(p))               return TEMPLATES.bowl;
  if (/\b(ball|sphere|orb)\b/.test(p))    return TEMPLATES.sphere;
  if (/\b(pipe|tube|ring)\b/.test(p))     return TEMPLATES.tube;
  if (/\b(box|block|brick|cube)\b/.test(p)) return TEMPLATES.box;
  return TEMPLATES.mug; // sensible default for unknown prompts
}

const TEMPLATES: Record<string, string> = {
  mug: `\
const outer  = cylinder(95, 42);
const inner  = cylinder(88, 36).translate(0, 0, 8);
const body   = outer.subtract(inner);
const ringO  = cylinder(14, 26).rotateX(90);
const ringI  = cylinder(20, 17).rotateX(90);
const handle = ringO.subtract(ringI).translate(54, 0, 52);
return body.union(handle);`,

  table: `\
const top = box(1800, 900, 35).translate(0, 0, 715);
const leg = cylinder(715, 30);
const lFL = leg.translate( 850,  400, 0);
const lFR = leg.translate(-850,  400, 0);
const lBL = leg.translate( 850, -400, 0);
const lBR = leg.translate(-850, -400, 0);
return top.union(lFL).union(lFR).union(lBL).union(lBR);`,

  laptop: `\
const base   = box(330, 230, 22);
const pad    = box(290, 180, 4).translate(0,  0, 22);
const lid    = box(330, 230, 8).translate(0, -5, 30);
const screen = box(290, 185, 3).translate(0, -5, 35);
return base.union(pad).union(lid).union(screen);`,

  gear: `\
const rim  = cylinder(20, 55).subtract(cylinder(20, 40));
const hub  = cylinder(20, 14);
const bore = cylinder(22, 7);
const t    = box(14, 12, 20).translate(55, 0, 0);
const ring = rim
  .union(t.rotateZ(  0)).union(t.rotateZ( 30)).union(t.rotateZ( 60))
  .union(t.rotateZ( 90)).union(t.rotateZ(120)).union(t.rotateZ(150))
  .union(t.rotateZ(180)).union(t.rotateZ(210)).union(t.rotateZ(240))
  .union(t.rotateZ(270)).union(t.rotateZ(300)).union(t.rotateZ(330));
return ring.union(hub).subtract(bore);`,

  car: `\
const chassis = box(4500, 1900, 400).translate(0,    0,  200);
const cabin   = box(2400, 1800, 700).translate(0,    0,  800);
const bumperF = box( 200, 1900, 300).translate( 2350, 0,  300);
const bumperR = box( 200, 1900, 300).translate(-2350, 0,  300);
const whl     = cylinder(215, 330).rotateX(90);
const wFL = whl.translate( 1500,  1100, 330);
const wFR = whl.translate( 1500, -1100, 330);
const wRL = whl.translate(-1500,  1100, 330);
const wRR = whl.translate(-1500, -1100, 330);
return chassis.union(cabin).union(bumperF).union(bumperR)
  .union(wFL).union(wFR).union(wRL).union(wRR);`,

  bowl: `\
const outer = sphere(70).translate(0, 0, 70);
const inner = sphere(64).translate(0, 0, 76);
const cap   = box(200, 200, 80).translate(0, 0, 110);
return outer.subtract(inner).subtract(cap);`,

  sphere: `\
return sphere(40).translate(0, 0, 40);`,

  tube: `\
const outer = cylinder(80, 25);
const bore  = cylinder(80, 18);
return outer.subtract(bore);`,

  box: `\
return box(80, 50, 30);`,
};
