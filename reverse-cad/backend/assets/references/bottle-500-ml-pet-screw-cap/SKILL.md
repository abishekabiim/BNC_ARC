# bottle 500 ml PET with screw cap — 4 parts (assembly)

Push `cad/bottle-500-ml-pet-screw-cap.dsl` as-is to `POST /api/preview`.

Parts: Bottle body (blow-moulded PET, 0.35 wall, champagne push-up base, label panel, PCO 1881 finish with
support ring Ø33 + tamper bead), Screw cap (HDPE, 1.5° draft given by the user, R1 top edge, 48 knurls,
bore-seal plug), Tamper-evident band (1.5° draft, lip under the bead, 8 bridges), Label (0.2 wrap, z 47–112).
Overall Ø65 × 217.3 (bottle 216 to the neck top). Body volume 16.2 cm³ ≈ 22.4 g PET (Petainer 500 ml: 22.5 g, Ø65).

## Revisions
- 2026-12-01 request #170 ("bottle"): first build. Neck thread is a PLAIN band at the major diameter Ø27.43
  (cosmetic thread). thread() made build-cli run past 10 min, so it was left out. The cap bore is plain Ø27.73.
  KNOWN DEFECT: `--min-radius=0.5` FAILED with 955 of 1325 edges sharp. Two causes: no final
  `fillet(bottle, RMIN, "break")` after the cavity subtract (that pass was too slow on the 0.35 wall), and
  sharp corners in the cavity profile, at (17, 3.39) and (21, 0.35). Other sharp edges are the bore step at
  z 205.5 and the support-ring roots at z 198 / 199.5. Fix before pushing this folder again.
