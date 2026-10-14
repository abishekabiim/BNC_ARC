// CFL Template: bearing_seat_single_row v1.0.0
// Params: bore_diameter_mm={{bore_diameter_mm}} depth_mm={{depth_mm}} fit_type={{fit_type}}
//
// Subtract a cylindrical bore from the parent body,
// add a lead-in chamfer, then cut a snap-ring retention groove.

const bearingSeat = subtract(
  parent,
  cylinder({{depth_mm}}, {{bore_diameter_mm / 2}})
);

const bearingSeat_chamfered = chamfer(
  bearingSeat,
  {{chamfer_lead_in_mm}},
  "entry_edge"
);

const bearingSeat_final = subtract(
  bearingSeat_chamfered,
  translate(
    torus(
      {{bore_diameter_mm / 2 + retention_groove_depth_mm * 0.5}},
      {{retention_groove_depth_mm * 0.5}}
    ),
    0, 0, {{depth_mm - retention_groove_depth_mm - 1.0}}
  )
);
