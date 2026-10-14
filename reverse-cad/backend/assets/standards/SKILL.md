---
name: bnc-parametric-standard
version: 1
description: >
  How BNC ARC writes a parametric model: what features and sketches are called, how its
  parameters are labelled, whether it carries a parameter table, and what a finished file
  must satisfy. Loaded by the STEP → parametric converter (FCStd export and the editable
  script of an imported part) and handed to the ARC engine when it corrects a model against
  a 2D drawing. This is the default: it describes what the converter does when no company
  standard has been loaded. Copy it, change the rules, and load it from Parametric ▸ Standards.
---

# BNC parametric modelling standard

A parametric model is only useful to the next engineer if it is built the way the team builds
models. This file is that agreement, in two parts:

- the **rules block** below is read by the converter and followed exactly;
- the **prose** after it is for people and for the ARC engine, which reads this file before it
  edits a model (for instance when it corrects one against a drawing).

## Rules the converter applies

Every key is optional. Leave one out and the converter keeps its own behaviour for it.

```json standards
{
  "document": { "company": "", "author": "", "comment": "", "license": "" },

  "names": {},

  "parameters": {
    "labels": {
      "length": "Length {value}",
      "width": "Width {value}",
      "height": "Height {value}",
      "depth": "Depth {value}",
      "diameter": "Diameter {value}",
      "hole_diameter": "Hole diameter {value}",
      "corner_radius": "Corner radius {value}",
      "fillet_radius": "Fillet radius {value}",
      "chamfer": "Chamfer {value}",
      "count": "Count {value}",
      "size_percent": "Size percent"
    },
    "max": 30,
    "min_factor": 0.2,
    "max_factor": 3
  },

  "parameter_table": false,

  "sketches": { "arcs_for_facets": true },

  "require": {
    "fully_constrained_sketches": true,
    "no_fixed_geometry": false,
    "max_volume_deviation_pct": 0.5
  }
}
```

### What each rule does

| Rule | Effect |
|---|---|
| `document.company` / `author` / `comment` / `license` | Written into the FCStd's document properties. Empty = left as they are. |
| `names.body`, `pad`, `pocket`, `revolution`, `groove`, `loft`, `cut_loft`, `helix`, `pattern`, `fillet`, `chamfer`, `boolean` | The label each feature gets in the model tree. `{n}` is the running number of that kind in the file, `{body}` the label of its body, `{part}` the part's name. Example: `"pad": "Boss-Extrude{n}"`. |
| `names.sketch` | The label of a sketch. `{feature}` is the label of the feature it drives, `{k}` its number when a feature (a loft) has several, `{n}` the running number. Example: `"SK_{feature}"`. |
| `parameters.labels.<kind>` | How a parameter of that kind is labelled in the app's PARAMS panel and in the script. `{value}` is its value as read, `{n}` the running number of that kind. Kinds: `length`, `width`, `height`, `depth`, `diameter`, `hole_diameter`, `corner_radius`, `fillet_radius`, `chamfer`, `count`, `size_percent`. |
| `parameters.max` | The most parameters a script declares (the rest stay plain numbers). |
| `parameters.min_factor` / `max_factor` | The slider range of a parameter, as multiples of its value. |
| `parameter_table` | `false`, or `{ "name": "Parameters", "include": ["lengths", "counts", "blends", "diameters"] }`: the FCStd gets a spreadsheet of that name listing pad / pocket lengths, pattern counts, fillet and chamfer sizes and hole diameters, and the features take their values from it. Change a cell, the model follows. |
| `sketches.arcs_for_facets` | `true`: a curve the STEP holds as a row of flat facets is rebuilt as true arcs (one smooth face). `false`: outlines stay exactly as they are in the file. |
| `require.fully_constrained_sketches` | The report says the file does not meet the standard if any sketch has a degree of freedom left. |
| `require.no_fixed_geometry` | ...or if any piece had to be kept as fixed (non-parametric) geometry. |
| `require.max_volume_deviation_pct` | ...or if the result's volume is further than this from the STEP's. |

A rule the converter does not know is reported back when the file is loaded, and ignored.

## How we model (for people and for the ARC engine)

- One feature per real feature of the part: a pad for a boss, a pocket for a recess, one
  revolution for a turned outline, one pattern for whatever repeats. Not a feature per slice.
- Every sketch fully constrained, dimensioned the way the drawing dimensions it: where an edge
  lies and how far a hole is from the datum, not the length of every segment.
- A dimension the drawing calls out is a parameter with that value; change the parameter, never
  the coordinates it drives.
- When a model is corrected against a drawing, only what the drawing contradicts is changed.
  A parameter keeps its name; its label is rewritten to the new value where the label carries
  the value.
- Units are millimetres and degrees.
