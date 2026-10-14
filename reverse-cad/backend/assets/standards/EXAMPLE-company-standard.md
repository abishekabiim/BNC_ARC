---
name: example-company-standard
version: 1
description: >
  An example of a company standard for the STEP → parametric converter: features and sketches
  renamed the way a drawing office names them, parameters labelled by kind and number, a
  parameter table in the FCStd, and a strict acceptance rule. Edit it to your own standard and
  load it from Parametric ▸ Standards.
---

# Example company standard

```json standards
{
  "document": { "company": "BNC Motors", "author": "Design office", "comment": "Converted by BNC ARC to the company parametric standard" },

  "names": {
    "body": "{part}",
    "pad": "Boss-Extrude{n}",
    "pocket": "Cut-Extrude{n}",
    "revolution": "Revolve{n}",
    "groove": "Cut-Revolve{n}",
    "loft": "Loft{n}",
    "cut_loft": "Cut-Loft{n}",
    "pattern": "CirPattern{n}",
    "fillet": "Fillet{n}",
    "chamfer": "Chamfer{n}",
    "sketch": "SK_{feature}"
  },

  "parameters": {
    "labels": {
      "length": "L{n} length {value}",
      "width": "W{n} width {value}",
      "height": "H{n} height {value}",
      "depth": "DP{n} depth {value}",
      "diameter": "D{n} diameter {value}",
      "hole_diameter": "HD{n} hole diameter {value}",
      "corner_radius": "CR{n} corner radius {value}",
      "fillet_radius": "R{n} fillet radius {value}",
      "chamfer": "C{n} chamfer {value}",
      "count": "N{n} count {value}"
    },
    "max": 40
  },

  "parameter_table": { "name": "Parameters", "include": ["lengths", "counts", "blends", "diameters"] },

  "sketches": { "arcs_for_facets": true },

  "require": {
    "fully_constrained_sketches": true,
    "no_fixed_geometry": true,
    "max_volume_deviation_pct": 0.1
  }
}
```

## How we model

- Datum: the part sits on the XY plane, its axis of symmetry on Z.
- Bosses before cuts; patterns and blends last.
- Every called-out dimension is a named parameter; nothing is edited by dragging geometry.
