// Research Lab upgrades. Each general has ~8–10: shared global upgrades plus
// two exclusive ones. Applied through the same mods system as skills.
//   mods follow the generals.js convention.

export const UPGRADES = {
  // Global (available to everyone)
  up_armor: { name: 'Composite Armor', desc: 'Vehicles and ships +20% HP.', cost: 1200, time: 20, mods: { hp: { vehicles: 1.2, ships: 1.2 } } },
  up_shells: { name: 'HE Shells', desc: 'Vehicles and ships +15% damage.', cost: 1400, time: 22, mods: { damage: { vehicles: 1.15, ships: 1.15 } } },
  up_tooling: { name: 'Rapid Tooling', desc: 'All production 25% faster.', cost: 1100, time: 18, mods: { build: 1.25 } },
  up_sensors: { name: 'Sensor Suite', desc: 'All units +1.5 sight.', cost: 1000, time: 18, mods: { sight: { all: 1.5 } } },
  up_engines: { name: 'Engine Tuning', desc: 'All vehicles and ships +15% speed.', cost: 1000, time: 18, mods: { speed: { vehicles: 1.15, ships: 1.15 } } },
  up_nanobots: { name: 'Repair Nanobots', desc: 'Vehicles, ships and air slowly regenerate 1 HP/s.', cost: 1500, time: 24, mods: { regen: { vehicles: 1, ships: 1, air: 1 } } },
  up_fieldrations: { name: 'Field Rations', desc: 'Infantry +25% HP and damage.', cost: 1200, time: 20, mods: { hp: { infantry: 1.25 }, damage: { infantry: 1.25 } } },
  up_uavai: { name: 'UAV Autopilot', desc: 'UAV drones scout unexplored areas on their own.', cost: 900, time: 15, grants: ['uav_ai'] },
  // Tank exclusive
  up_tank_reactive: { name: 'Reactive Armor', desc: 'Tank generals: vehicles +15% HP, +10% damage.', cost: 1600, time: 24, general: 'tank', mods: { hp: { vehicles: 1.15 }, damage: { vehicles: 1.1 } } },
  up_tank_twin: { name: 'Twin-Turret Drivetrain', desc: 'Tank generals: tanks reload 20% faster.', cost: 1500, time: 22, general: 'tank', mods: { reload: { vehicles: 0.8 } } },
  // Infantry exclusive
  up_inf_marksman: { name: 'Marksman Training', desc: 'Infantry generals: infantry +20% damage, +1 sight.', cost: 1400, time: 20, general: 'infantry', mods: { damage: { infantry: 1.2 }, sight: { infantry: 1 } } },
  up_inf_shock: { name: 'Shock Troops', desc: 'Infantry generals: infantry cost 20% less.', cost: 1300, time: 20, general: 'infantry', mods: { cost: { infantry: 0.8 } } },
  // Air exclusive
  up_air_afterburner: { name: 'Afterburners', desc: 'Air generals: air units +25% speed.', cost: 1400, time: 20, general: 'air', mods: { speed: { air: 1.25 } } },
  up_air_lace: { name: 'LACE Paint', desc: 'Air generals: aircraft +20% HP and damage.', cost: 1600, time: 24, general: 'air', mods: { hp: { air: 1.2 }, damage: { air: 1.2 } } },
  // Naval exclusive
  up_nav_sonar: { name: 'Sonar Array', desc: 'Naval generals: ships +2 sight, +1 range.', cost: 1300, time: 20, general: 'naval', mods: { sight: { ships: 2 }, range: { ships: 1 } } },
  up_nav_tracks: { name: 'Amphibious Tracks', desc: 'Naval generals: amphibious vehicles +30% HP/speed.', cost: 1300, time: 20, general: 'naval', mods: { hp: { vehicles: 1.15 }, speed: { vehicles: 1.15 } } },
  // Spec-Ops exclusive
  up_spec_optics: { name: 'Ghost Optics', desc: 'Spec-Ops: snipers and infantry +1.5 sight, cloaked units +15% damage.', cost: 1400, time: 20, general: 'specops', mods: { sight: { infantry: 1.5 }, damage: { infantry: 1.15 } } },
  up_spec_kit: { name: 'Sabotage Kit', desc: 'Spec-Ops: engineers capture instantly against buildings below 50% HP too.', cost: 1200, time: 18, general: 'specops', mods: { captureSpeed: 1.5 } },
};

export const UPGRADE_IDS = Object.keys(UPGRADES);
export const upgradesFor = (generalId) => UPGRADE_IDS.filter((id) => !UPGRADES[id].general || UPGRADES[id].general === generalId);
