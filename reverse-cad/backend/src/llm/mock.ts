import type { GenerateResult, LlmProvider } from "./provider";

/**
 * Offline fallback provider — DEV / TEST ONLY.
 *
 * Activated exclusively via:   LLM_PROVIDER=mock npm run dev
 *
 * Returns flat-assignment DSL that compiles through compileDsl() → compileAndRender()
 * so the full geometry pipeline can be exercised without an API key.
 *
 * DO NOT use in production. Set ANTHROPIC_API_KEY instead.
 */
export class MockProvider implements LlmProvider {
  readonly name = "mock" as const;

  async generate(prompt: string, _onProgress?: (msg: string) => void, _images?: import("./provider").UploadedImage[], _referenceImages?: import("./provider").ReferenceImage[], _skipGenerators?: boolean, _cadContext?: string): Promise<GenerateResult> {
    const code = pickTemplate(prompt.toLowerCase());
    return { code, model: "mock-templates-v2", provider: "mock", attempts: 1, codeLanguage: "dsl" };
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
  return TEMPLATES.mug;
}

const TEMPLATES: Record<string, string> = {
  mug: `\
outer = cylinder(95, 42)
inner = cylinder(88, 36)
inner_t = translate(inner, 0, 0, 8)
body = subtract(outer, inner_t)
ringO_raw = cylinder(14, 26)
ringO = rotateX(ringO_raw, 90)
ringI_raw = cylinder(20, 17)
ringI = rotateX(ringI_raw, 90)
handle_raw = subtract(ringO, ringI)
handle = translate(handle_raw, 54, 0, 52)
union(body, handle)`,

  table: `\
top = translate(box(1800, 900, 35), 0, 0, 715)
leg = cylinder(715, 30)
lFL = translate(leg, 850, 400, 0)
lFR = translate(leg, -850, 400, 0)
lBL = translate(leg, 850, -400, 0)
lBR = translate(leg, -850, -400, 0)
t1 = union(top, lFL)
t2 = union(t1, lFR)
t3 = union(t2, lBL)
union(t3, lBR)`,

  laptop: `\
base = box(330, 230, 22)
pad = translate(box(290, 180, 4), 0, 0, 22)
lid = translate(box(330, 230, 8), 0, -5, 30)
screen = translate(box(290, 185, 3), 0, -5, 35)
t1 = union(base, pad)
t2 = union(t1, lid)
union(t2, screen)`,

  gear: `\
body = subtract(cylinder(20, 55), cylinder(20, 40))
hub = cylinder(20, 14)
bore = cylinder(22, 7)
with_hub = union(body, hub)
subtract(with_hub, bore)`,

  car: `\
chassis = translate(box(4500, 1900, 400), 0, 0, 200)
cabin = translate(box(2400, 1800, 700), 0, 0, 800)
bumperF = translate(box(200, 1900, 300), 2350, 0, 300)
bumperR = translate(box(200, 1900, 300), -2350, 0, 300)
whl = rotateX(cylinder(215, 330), 90)
wFL = translate(whl, 1500, 1100, 330)
wFR = translate(whl, 1500, -1100, 330)
wRL = translate(whl, -1500, 1100, 330)
wRR = translate(whl, -1500, -1100, 330)
t1 = union(chassis, cabin)
t2 = union(t1, bumperF)
t3 = union(t2, bumperR)
t4 = union(t3, wFL)
t5 = union(t4, wFR)
t6 = union(t5, wRL)
union(t6, wRR)`,

  bowl: `\
outer = translate(sphere(70), 0, 0, 70)
inner = translate(sphere(64), 0, 0, 76)
cap = translate(box(200, 200, 80), 0, 0, 110)
body = subtract(outer, inner)
subtract(body, cap)`,

  sphere: `\
translate(sphere(40), 0, 0, 40)`,

  tube: `\
outer = cylinder(80, 25)
bore = cylinder(80, 18)
subtract(outer, bore)`,

  box: `\
box(80, 50, 30)`,
};
