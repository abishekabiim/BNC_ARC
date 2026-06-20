import type { DecompositionResult } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Gear examples
// ─────────────────────────────────────────────────────────────────────────────

export const EXAMPLE_SPUR_GEAR: DecompositionResult = {
  objectType: "gear",
  components: [
    { id: "rim",  canonicalType: "gear_disc", quantity: 1, required: true,  sizeHint: { height: 20, radius: 60 }, generatorTrigger: true  },
    { id: "hub",  canonicalType: "gear_hub",  quantity: 1, required: true,  sizeHint: { height: 20, radius: 15 }, generatorTrigger: false },
    { id: "bore", canonicalType: "bore",      quantity: 1, required: true,  sizeHint: { height: 22, radius: 8  }, generatorTrigger: false },
  ],
  assemblyHints: [
    { type: "ground_contact", primary: "rim"                                   },
    { type: "axis_alignment", primary: "rim",  secondary: "hub",  axis: "z"   },
    { type: "axis_alignment", primary: "hub",  secondary: "bore", axis: "z"   },
  ],
  generatorRequired: true,
};

export const EXAMPLE_BEVEL_GEAR: DecompositionResult = {
  objectType: "gear",
  components: [
    { id: "rim",  canonicalType: "gear_disc", quantity: 1, required: true, sizeHint: { height: 15, radius: 45 }, generatorTrigger: true  },
    { id: "hub",  canonicalType: "gear_hub",  quantity: 1, required: true, sizeHint: { height: 15, radius: 10 }, generatorTrigger: false },
    { id: "bore", canonicalType: "bore",      quantity: 1, required: true, sizeHint: { height: 17, radius: 6  }, generatorTrigger: false },
  ],
  assemblyHints: [
    { type: "ground_contact", primary: "rim"                                  },
    { type: "axis_alignment", primary: "rim", secondary: "hub",  axis: "z"   },
    { type: "axis_alignment", primary: "hub", secondary: "bore", axis: "z"   },
  ],
  generatorRequired: true,
};

// ─────────────────────────────────────────────────────────────────────────────
// Bearing examples
// ─────────────────────────────────────────────────────────────────────────────

export const EXAMPLE_DEEP_GROOVE_BEARING: DecompositionResult = {
  objectType: "bearing",
  components: [
    { id: "outer_race", canonicalType: "bearing_outer_race", quantity: 1,  required: true,  sizeHint: { height: 14, radius: 23 }, generatorTrigger: false },
    { id: "inner_race", canonicalType: "bearing_inner_race", quantity: 1,  required: true,  sizeHint: { height: 14, radius: 12 }, generatorTrigger: false },
    { id: "balls",      canonicalType: "bearing_ball",       quantity: 9,  required: true,  sizeHint: { radius: 4              }, generatorTrigger: true  },
    { id: "cage",       canonicalType: "bearing_cage",       quantity: 1,  required: false, sizeHint: { height: 12, radius: 17 }, generatorTrigger: false },
  ],
  assemblyHints: [
    { type: "axis_alignment", primary: "outer_race", secondary: "inner_race", axis: "z" },
    { type: "radial_pattern", primary: "balls",      value: 9                            },
  ],
  generatorRequired: true,
};

export const EXAMPLE_THRUST_BEARING: DecompositionResult = {
  objectType: "bearing",
  components: [
    { id: "washer_upper", canonicalType: "bearing_outer_race", quantity: 1,  required: true, sizeHint: { height: 8, radius: 28 }, generatorTrigger: false },
    { id: "washer_lower", canonicalType: "bearing_inner_race", quantity: 1,  required: true, sizeHint: { height: 8, radius: 15 }, generatorTrigger: false },
    { id: "balls",        canonicalType: "bearing_ball",       quantity: 12, required: true, sizeHint: { radius: 3             }, generatorTrigger: true  },
  ],
  assemblyHints: [
    { type: "axis_alignment", primary: "washer_upper", secondary: "washer_lower", axis: "z" },
    { type: "radial_pattern", primary: "balls",        value: 12                             },
  ],
  generatorRequired: true,
};

// ─────────────────────────────────────────────────────────────────────────────
// Bicycle example
// ─────────────────────────────────────────────────────────────────────────────

export const EXAMPLE_MOUNTAIN_BICYCLE: DecompositionResult = {
  objectType: "bicycle",
  components: [
    { id: "front_wheel",  canonicalType: "wheel",      quantity: 1, required: true,  sizeHint: { height: 15, radius: 355             }, generatorTrigger: false },
    { id: "rear_wheel",   canonicalType: "wheel",      quantity: 1, required: true,  sizeHint: { height: 15, radius: 355             }, generatorTrigger: false },
    { id: "down_tube",    canonicalType: "frame_tube", quantity: 1, required: true,  sizeHint: { height: 480, radius: 22             }, generatorTrigger: false },
    { id: "top_tube",     canonicalType: "frame_tube", quantity: 1, required: true,  sizeHint: { height: 580, radius: 19             }, generatorTrigger: false },
    { id: "seat_tube",    canonicalType: "frame_tube", quantity: 1, required: true,  sizeHint: { height: 400, radius: 19             }, generatorTrigger: false },
    { id: "fork_left",    canonicalType: "fork_blade", quantity: 1, required: true,  sizeHint: { height: 430, radius: 18             }, generatorTrigger: false },
    { id: "fork_right",   canonicalType: "fork_blade", quantity: 1, required: true,  sizeHint: { height: 430, radius: 18             }, generatorTrigger: false },
    { id: "handlebar",    canonicalType: "handlebar",  quantity: 1, required: true,  sizeHint: { width: 680, radius: 11              }, generatorTrigger: false },
    { id: "seat",         canonicalType: "seat",       quantity: 1, required: true,  sizeHint: { width: 280, depth: 145, height: 60  }, generatorTrigger: false },
    { id: "crank_arm_l",  canonicalType: "crank_arm",  quantity: 1, required: true,  sizeHint: { height: 175, radius: 12             }, generatorTrigger: false },
    { id: "crank_arm_r",  canonicalType: "crank_arm",  quantity: 1, required: true,  sizeHint: { height: 175, radius: 12             }, generatorTrigger: false },
    { id: "pedal_l",      canonicalType: "pedal",      quantity: 1, required: false, sizeHint: { width: 110, depth: 85, height: 15   }, generatorTrigger: false },
    { id: "pedal_r",      canonicalType: "pedal",      quantity: 1, required: false, sizeHint: { width: 110, depth: 85, height: 15   }, generatorTrigger: false },
  ],
  assemblyHints: [
    { type: "ground_contact", primary: "front_wheel"                                         },
    { type: "ground_contact", primary: "rear_wheel"                                          },
    { type: "symmetric",      primary: "fork_left",   secondary: "fork_right"                },
    { type: "symmetric",      primary: "crank_arm_l", secondary: "crank_arm_r"               },
    { type: "symmetric",      primary: "pedal_l",     secondary: "pedal_r"                   },
    { type: "spacing",        primary: "front_wheel", secondary: "rear_wheel", value: 1050   },
  ],
  generatorRequired: false,
};

// ─────────────────────────────────────────────────────────────────────────────
// Robot arm example
// ─────────────────────────────────────────────────────────────────────────────

export const EXAMPLE_ROBOT_ARM: DecompositionResult = {
  objectType: "robot_arm",
  components: [
    { id: "base",      canonicalType: "base_plate",   quantity: 1, required: true,  sizeHint: { width: 300, depth: 300, height: 50 }, generatorTrigger: false },
    { id: "shoulder",  canonicalType: "joint_body",   quantity: 1, required: true,  sizeHint: { height: 120, radius: 80             }, generatorTrigger: false },
    { id: "upper_arm", canonicalType: "link_segment", quantity: 1, required: true,  sizeHint: { height: 430, radius: 55             }, generatorTrigger: false },
    { id: "elbow",     canonicalType: "joint_body",   quantity: 1, required: true,  sizeHint: { height: 100, radius: 65             }, generatorTrigger: false },
    { id: "forearm",   canonicalType: "link_segment", quantity: 1, required: true,  sizeHint: { height: 380, radius: 45             }, generatorTrigger: false },
    { id: "wrist",     canonicalType: "wrist_body",   quantity: 1, required: true,  sizeHint: { height: 90,  radius: 55             }, generatorTrigger: false },
    { id: "flange",    canonicalType: "tool_flange",  quantity: 1, required: true,  sizeHint: { height: 28,  radius: 63             }, generatorTrigger: false },
    { id: "jaw_left",  canonicalType: "gripper_jaw",  quantity: 1, required: false, sizeHint: { height: 80,  radius: 18             }, generatorTrigger: false },
    { id: "jaw_right", canonicalType: "gripper_jaw",  quantity: 1, required: false, sizeHint: { height: 80,  radius: 18             }, generatorTrigger: false },
  ],
  assemblyHints: [
    { type: "ground_contact", primary: "base"                                      },
    { type: "stacked",        primary: "base",      secondary: "shoulder"          },
    { type: "connects",       primary: "shoulder",  secondary: "upper_arm"         },
    { type: "connects",       primary: "upper_arm", secondary: "elbow"             },
    { type: "connects",       primary: "elbow",     secondary: "forearm"           },
    { type: "connects",       primary: "forearm",   secondary: "wrist"             },
    { type: "connects",       primary: "wrist",     secondary: "flange"            },
    { type: "symmetric",      primary: "jaw_left",  secondary: "jaw_right"         },
  ],
  generatorRequired: false,
};

// ─────────────────────────────────────────────────────────────────────────────
// Laptop example
// ─────────────────────────────────────────────────────────────────────────────

export const EXAMPLE_LAPTOP: DecompositionResult = {
  objectType: "laptop",
  components: [
    { id: "chassis",     canonicalType: "laptop_chassis", quantity: 1, required: true, sizeHint: { width: 358, depth: 243, height: 18 }, generatorTrigger: false },
    { id: "keyboard",    canonicalType: "keyboard_deck",  quantity: 1, required: true, sizeHint: { width: 330, depth: 110, height: 4  }, generatorTrigger: false },
    { id: "lid",         canonicalType: "lid_body",       quantity: 1, required: true, sizeHint: { width: 358, depth: 237, height: 10 }, generatorTrigger: false },
    { id: "screen",      canonicalType: "screen_panel",   quantity: 1, required: true, sizeHint: { width: 340, depth: 213, height: 5  }, generatorTrigger: false },
    { id: "trackpad",    canonicalType: "trackpad",       quantity: 1, required: true, sizeHint: { width: 130, depth: 85,  height: 3  }, generatorTrigger: false },
    { id: "hinge_left",  canonicalType: "hinge_barrel",   quantity: 1, required: true, sizeHint: { height: 18, radius: 7              }, generatorTrigger: false },
    { id: "hinge_right", canonicalType: "hinge_barrel",   quantity: 1, required: true, sizeHint: { height: 18, radius: 7              }, generatorTrigger: false },
  ],
  assemblyHints: [
    { type: "ground_contact", primary: "chassis"                                           },
    { type: "axis_alignment", primary: "hinge_left", secondary: "hinge_right", axis: "x"  },
    { type: "symmetric",      primary: "hinge_left", secondary: "hinge_right"              },
  ],
  generatorRequired: false,
};

// ─────────────────────────────────────────────────────────────────────────────
// Pulley examples
// ─────────────────────────────────────────────────────────────────────────────

export const EXAMPLE_VBELT_PULLEY: DecompositionResult = {
  objectType: "pulley",
  components: [
    { id: "disc",         canonicalType: "pulley_disc",      quantity: 1, required: true, sizeHint: { height: 40, radius: 80 }, generatorTrigger: false },
    { id: "flange_left",  canonicalType: "pulley_flange",    quantity: 1, required: true, sizeHint: { height: 8,  radius: 90 }, generatorTrigger: false },
    { id: "flange_right", canonicalType: "pulley_flange",    quantity: 1, required: true, sizeHint: { height: 8,  radius: 90 }, generatorTrigger: false },
    { id: "groove",       canonicalType: "v_groove_element", quantity: 1, required: true, sizeHint: { height: 20, radius: 82 }, generatorTrigger: false },
    { id: "hub",          canonicalType: "hub",              quantity: 1, required: true, sizeHint: { height: 45, radius: 25 }, generatorTrigger: false },
    { id: "bore",         canonicalType: "bore",             quantity: 1, required: true, sizeHint: { height: 43, radius: 12 }, generatorTrigger: false },
  ],
  assemblyHints: [
    { type: "ground_contact", primary: "disc"                                       },
    { type: "axis_alignment", primary: "disc",        secondary: "hub",  axis: "z" },
    { type: "axis_alignment", primary: "hub",         secondary: "bore", axis: "z" },
    { type: "symmetric",      primary: "flange_left", secondary: "flange_right"    },
  ],
  generatorRequired: false,
};

export const EXAMPLE_FLAT_BELT_PULLEY: DecompositionResult = {
  objectType: "pulley",
  components: [
    { id: "disc",         canonicalType: "pulley_disc",   quantity: 1, required: true, sizeHint: { height: 35, radius: 70 }, generatorTrigger: false },
    { id: "flange_left",  canonicalType: "pulley_flange", quantity: 1, required: true, sizeHint: { height: 6,  radius: 78 }, generatorTrigger: false },
    { id: "flange_right", canonicalType: "pulley_flange", quantity: 1, required: true, sizeHint: { height: 6,  radius: 78 }, generatorTrigger: false },
    { id: "groove",       canonicalType: "belt_groove",   quantity: 1, required: true, sizeHint: { height: 35, radius: 72 }, generatorTrigger: false },
    { id: "hub",          canonicalType: "hub",           quantity: 1, required: true, sizeHint: { height: 38, radius: 22 }, generatorTrigger: false },
    { id: "bore",         canonicalType: "bore",          quantity: 1, required: true, sizeHint: { height: 37, radius: 10 }, generatorTrigger: false },
  ],
  assemblyHints: [
    { type: "ground_contact", primary: "disc"                                       },
    { type: "axis_alignment", primary: "disc",        secondary: "hub",  axis: "z" },
    { type: "symmetric",      primary: "flange_left", secondary: "flange_right"    },
  ],
  generatorRequired: false,
};

// ─────────────────────────────────────────────────────────────────────────────
// Aggregated collection — all 9 canonical examples in object-family order
// ─────────────────────────────────────────────────────────────────────────────

export const CANONICAL_EXAMPLES: readonly DecompositionResult[] = [
  EXAMPLE_SPUR_GEAR,
  EXAMPLE_BEVEL_GEAR,
  EXAMPLE_DEEP_GROOVE_BEARING,
  EXAMPLE_THRUST_BEARING,
  EXAMPLE_MOUNTAIN_BICYCLE,
  EXAMPLE_ROBOT_ARM,
  EXAMPLE_LAPTOP,
  EXAMPLE_VBELT_PULLEY,
  EXAMPLE_FLAT_BELT_PULLEY,
];
