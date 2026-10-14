BASE = Param.number("Base Size", 100, 40, 200)
PLATE_T = Param.number("Plate Thickness", 12, 4, 40)
TOTAL_H = Param.number("Total Height", 60, 20, 150)
COL_W = Param.number("Column Size", 40, 10, 90)
FIN_W = Param.number("Fin Width", 10, 2, 40)
IN = COL_W / 2
OUT = BASE / 2
hf = FIN_W / 2
plate = box(BASE, BASE, PLATE_T)
column = box(COL_W, COL_W, TOTAL_H - PLATE_T)
column = translate(column, 0, 0, PLATE_T)
tri = [[IN - 2, PLATE_T], [OUT, PLATE_T], [IN, TOTAL_H], [IN - 2, TOTAL_H]]
f0 = sketch("xz", 0 - hf)
f0.polygon(tri)
f1 = sketch("xz", hf)
f1.polygon(tri)
finR = loft(f0, f1)
finB = rotateZ(finR, 90)
finL = rotateZ(finR, 180)
finF = rotateZ(finR, 270)
block = union(plate, column)
block = union(block, finR)
block = union(block, finB)
block = union(block, finL)
block = union(block, finF)
block = color(block, "#9aa0aa", "slottedPyramidBlock")
block
