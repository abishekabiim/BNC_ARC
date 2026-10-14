// CFL Template: pcb_standoff_m3_array v1.0.0
// Params: pcb_width_mm={{pcb_width_mm}} pcb_height_mm={{pcb_height_mm}}
//         standoff_height_mm={{standoff_height_mm}} boss_od_mm={{boss_od_mm}}
//
// Four-corner standoff boss array at PCB mounting positions.
// Each boss is a solid cylinder with a blind pilot hole at center.

const xSpan = {{pcb_width_mm - 2 * margin_mm}};
const ySpan = {{pcb_height_mm - 2 * margin_mm}};

const boss = subtract(
  cylinder({{standoff_height_mm}}, {{boss_od_mm / 2}}),
  cylinder({{standoff_height_mm}}, {{screw_pilot_diameter_mm / 2}})
);

const standoffs = linearPattern(
  linearPattern(
    translate(boss, {{margin_mm}}, {{margin_mm}}, 0),
    xSpan, 1, 2
  ),
  ySpan, 0, 2
);
