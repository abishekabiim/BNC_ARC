D = Param.number("Outer Diameter", 20, 10, 60)
RIM = Param.number("Rim Width", 0.4, 0, 2)
RSTAR = Param.number("Star Inner Radius", 3.9, 1, 9)
TBASE = Param.number("Base Thickness", 0.5, 0.2, 3)
TTOP = Param.number("Total Thickness", 1, 0.4, 5)
c18 = 0.9510565163
s18 = 0.3090169944
c54 = 0.5877852523
s54 = 0.8090169944
R = D / 2
RI = R - RIM / 0.8090169944
skPlateBot = sketch("xy", 0)
skPlateBot.polygon([[0, R], [-R * c18, R * s18], [-R * c54, -R * s54], [R * c54, -R * s54], [R * c18, R * s18]])
skPlateTop = sketch("xy", TBASE)
skPlateTop.polygon([[0, R], [-R * c18, R * s18], [-R * c54, -R * s54], [R * c54, -R * s54], [R * c18, R * s18]])
plate = loft(skPlateBot, skPlateTop)
core = cylinder(TBASE, 1)
plate = union(plate, core)
skEmbBot = sketch("xy", TBASE)
skEmbBot.polygon([[0, RI], [-RI * c18, RI * s18], [-RI * c54, -RI * s54], [RI * c54, -RI * s54], [RI * c18, RI * s18]])
skEmbTop = sketch("xy", TTOP)
skEmbTop.polygon([[0, RI], [-RSTAR * c54, RSTAR * s54], [-RI * c18, RI * s18], [-RSTAR * c18, -RSTAR * s18], [-RI * c54, -RI * s54], [0, -RSTAR], [RI * c54, -RI * s54], [RSTAR * c18, -RSTAR * s18], [RI * c18, RI * s18], [RSTAR * c54, RSTAR * s54]])
emboss = loft(skEmbBot, skEmbTop)
starEmblem = union(plate, emboss)
color(starEmblem, "#9aa0aa", "starEmblem")