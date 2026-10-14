// CFL Template: heatsink_fin_linear v1.0.0
// Params: base {{base_width_mm}}×{{base_length_mm}}×{{base_thickness_mm}} mm
//         fins: count={{fin_count}} height={{fin_height_mm}} thickness={{fin_thickness_mm}} pitch={{fin_pitch_mm}}
//
// Base plate + linear array of parallel fins with optional draft angle.

const base = box({{base_width_mm}}, {{base_length_mm}}, {{base_thickness_mm}});

const singleFin = extrude(
  draftedRect({{fin_thickness_mm}}, {{base_length_mm}}, {{fin_height_mm}}, {{draft_deg}}),
  {{fin_height_mm}}
);

const fins = linearPattern(
  translate(singleFin, 0, 0, {{base_thickness_mm}}),
  {{fin_pitch_mm}},
  0,
  {{fin_count}}
);

const heatsink = union(base, fins);
