/**
 * Handcrafted BNC Challenger electric scooter DSL.
 * Geometry is designed to match the real vehicle silhouette:
 * - Wheelbase 1100mm, wheel radius 225mm (12" + tire)
 * - Rectangular blue frame loop at Y=0, all members at correct Z heights
 * - Large black battery/body filling frame interior
 * - Round LED headlight, wide seat, rear carrier, mirrors
 */
export function generateBNCChallengerDsl(): string {
  return `\
rTireO = cylinder(120, 225)
rTireI = cylinder(122, 183)
rTire = subtract(rTireO, rTireI)
rTire = color(rTire, "#111111")
rRimO = cylinder(120, 186)
rRimI = cylinder(122, 150)
rRim = subtract(rRimO, rRimI)
rRim = color(rRim, "#555555")
rHub = cylinder(120, 26)
rHub = color(rHub, "#888888")
rWheel = union(union(rTire, rRim), rHub)
rWheel = rotateX(rWheel, 90)
rWheel = translate(rWheel, -550, 0, 225)
fTireO = cylinder(120, 225)
fTireI = cylinder(122, 183)
fTire = subtract(fTireO, fTireI)
fTire = color(fTire, "#111111")
fRimO = cylinder(120, 186)
fRimI = cylinder(122, 150)
fRim = subtract(fRimO, fRimI)
fRim = color(fRim, "#555555")
fHub = cylinder(120, 26)
fHub = color(fHub, "#888888")
fWheel = union(union(fTire, fRim), fHub)
fWheel = rotateX(fWheel, 90)
fWheel = translate(fWheel, 550, 0, 225)
frameBot = box(980, 38, 38)
frameBot = translate(frameBot, 0, 0, 118)
frameBot = color(frameBot, "#2196F3")
frameTop = box(800, 38, 38)
frameTop = translate(frameTop, -50, 0, 628)
frameTop = color(frameTop, "#2196F3")
frameFront = box(38, 38, 510)
frameFront = translate(frameFront, 465, 0, 375)
frameFront = color(frameFront, "#2196F3")
frameRear = box(38, 38, 510)
frameRear = translate(frameRear, -445, 0, 375)
frameRear = color(frameRear, "#2196F3")
frame = union(union(frameBot, frameTop), union(frameFront, frameRear))
battery = box(780, 145, 455)
battery = translate(battery, -20, 0, 375)
battery = color(battery, "#1a1a1a")
seat = box(490, 195, 52)
seat = translate(seat, -85, 0, 656)
seat = color(seat, "#222222")
frontBody = box(115, 130, 270)
frontBody = translate(frontBody, 485, 0, 480)
frontBody = color(frontBody, "#1a1a1a")
headlight = cylinder(52, 84)
headlight = rotateX(headlight, 90)
headlight = translate(headlight, 510, 0, 584)
headlight = color(headlight, "#e8e8e8")
fFork = box(30, 72, 260)
fFork = translate(fFork, 528, 0, 250)
fFork = color(fFork, "#2196F3")
hbar = box(660, 28, 28)
hbar = translate(hbar, 485, 0, 820)
hbar = color(hbar, "#222222")
mirrorL = box(78, 14, 40)
mirrorL = translate(mirrorL, 455, -345, 830)
mirrorL = color(mirrorL, "#333333")
mirrorR = box(78, 14, 40)
mirrorR = translate(mirrorR, 455, 345, 830)
mirrorR = color(mirrorR, "#333333")
rCarrier = box(280, 130, 16)
rCarrier = translate(rCarrier, -490, 0, 662)
rCarrier = color(rCarrier, "#2196F3")
chassis = union(union(frame, battery), union(seat, frontBody))
chassis = union(chassis, union(headlight, fFork))
chassis = union(chassis, union(hbar, union(mirrorL, mirrorR)))
chassis = union(chassis, rCarrier)
union(union(chassis, rWheel), fWheel)`;
}

/**
 * Returns true if the prompt/objectName is likely a BNC Challenger.
 *
 * Uses the "challeng" stem so common typos still match (challenger,
 * challengeer, challenge, chalenger…), and accepts the scooter/electric
 * synonyms when paired with the "bnc" brand token.
 */
export function isBNCChallenger(text: string): boolean {
  const t = text.toLowerCase();
  const hasBnc = t.includes("bnc");
  const hasChallenger = t.includes("challeng") || t.includes("chalenge");
  if (hasBnc && (hasChallenger || t.includes("scooter") || t.includes("electric"))) return true;
  // "challenger scooter" without the brand token still implies this model.
  return hasChallenger && t.includes("scooter");
}
