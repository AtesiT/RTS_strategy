// The five generals. Each has a completely unique skill tree:
// levels 2/3/4 grant a 1-of-3 choice, level 5 an ultimate 1-of-2 choice.
// Skill effects are data-driven where possible:
//   mods:    {damage:{cat:mul}, hp:{cat:mul}, speed:{cat:mul}, sight:bonus,
//             cost:{cat:mul}, build:mul, harvest:mul}
//   ability: {kind, cooldown, ...params} — handled by server systems/generals.js
// Categories: infantry, vehicles, air, ships, harvesters.

export const CATEGORIES = ['infantry', 'vehicles', 'air', 'ships', 'harvesters'];

export const GENERALS = {
  tank: {
    name: 'Tank General',
    title: 'Armored Warfare',
    desc: 'Heavy armour, crushing advances and artillery support.',
    auraBuilding: 'foundry',
    skills: {
      2: [
        { id: 'tank_armor', name: 'Reinforced Plate', desc: 'Vehicles +20% HP.', mods: { hp: { vehicles: 1.2 } } },
        { id: 'tank_guns', name: 'High-Velocity Guns', desc: 'Vehicles +18% damage.', mods: { damage: { vehicles: 1.18 } } },
        { id: 'tank_supply', name: 'Supply Drop', desc: 'Active: +$1,500 immediately.', ability: { kind: 'supply', cooldown: 120, amount: 1500 } },
      ],
      3: [
        { id: 'tank_barrage', name: 'Artillery Barrage', desc: 'Active: call a devastating shell barrage on an area.', ability: { kind: 'barrage', cooldown: 75, radius: 3.5, damage: 320, shells: 6 } },
        { id: 'tank_drills', name: 'Armored Drills', desc: 'Vehicles train 25% faster, cost 10% less.', mods: { build: 1.25, cost: { vehicles: 0.9 } } },
        { id: 'tank_mortar', name: 'Mortar Crews', desc: 'Artillery +30% damage and +1 range.', mods: { damage: { vehicles: 1.12 }, range: { vehicles: 1 } } },
      ],
      4: [
        { id: 'tank_repair', name: 'Combat Repair', desc: 'Vehicles regenerate 2 HP/s out of combat and +10% HP.', mods: { hp: { vehicles: 1.1 }, regen: { vehicles: 2 } } },
        { id: 'tank_overdrive', name: 'Overdrive Engines', desc: 'Vehicles +20% speed.', mods: { speed: { vehicles: 1.2 } } },
        { id: 'tank_scan', name: 'Battlefield Scan', desc: 'Active: reveal an area for 15 s.', ability: { kind: 'scan', cooldown: 60, radius: 11, time: 15 } },
      ],
      5: [
        { id: 'tank_ultimate_storm', name: 'Steel Storm', desc: 'Ultimate: vehicles +25% damage, +20% speed, +15% HP while you own a Foundry.', mods: { damage: { vehicles: 1.25 }, speed: { vehicles: 1.2 }, hp: { vehicles: 1.15 } }, requiresBuilding: 'foundry' },
        { id: 'tank_ultimate_barrage', name: 'Railgun Barrage', desc: 'Ultimate active: massive railgun strike on an area.', ability: { kind: 'barrage', cooldown: 110, radius: 4.5, damage: 700, shells: 8 } },
      ],
    },
  },
  infantry: {
    name: 'Infantry General',
    title: 'Overwhelming Numbers',
    desc: 'Cheap, fast, numerous infantry and garrison warfare.',
    auraBuilding: 'muster',
    skills: {
      2: [
        { id: 'inf_mass', name: 'Mass Production', desc: 'Infantry cost 25% less, train 20% faster.', mods: { cost: { infantry: 0.75 }, build: 1.2 } },
        { id: 'inf_weapons', name: 'Infantry Weapons', desc: 'Infantry +20% damage.', mods: { damage: { infantry: 1.2 } } },
        { id: 'inf_para', name: 'Paradrop', desc: 'Active: drop 4 Riflemen at a target point.', ability: { kind: 'paradrop', cooldown: 70, count: 4 } },
      ],
      3: [
        { id: 'inf_vests', name: 'Kevlar Vests', desc: 'Infantry +35% HP.', mods: { hp: { infantry: 1.35 } } },
        { id: 'inf_medic', name: 'Combat Medics', desc: 'Infantry regenerate 1.5 HP/s.', mods: { regen: { infantry: 1.5 } } },
        { id: 'inf_bunker', name: 'Fortified Positions', desc: 'Garrisoned infantry deal +40% damage; bunkers +30% HP.', mods: { damage: { infantry: 1.12 }, hp: { buildings: 1.3 } } },
      ],
      4: [
        { id: 'inf_sprint', name: 'Raid Training', desc: 'Infantry +25% speed, +2 sight.', mods: { speed: { infantry: 1.25 }, sight: { infantry: 2 } } },
        { id: 'inf_supply', name: 'Supply Drop', desc: 'Active: +$1,500 immediately.', ability: { kind: 'supply', cooldown: 120, amount: 1500 } },
        { id: 'inf_apc', name: 'Mechanized Assault', desc: 'APCs +25% damage and speed.', mods: { damage: { vehicles: 1.25 }, speed: { vehicles: 1.1 } } },
      ],
      5: [
        { id: 'inf_ultimate_legion', name: 'Iron Legion', desc: 'Ultimate: infantry +30% damage/HP while you own a Muster Hall.', mods: { damage: { infantry: 1.3 }, hp: { infantry: 1.3 } }, requiresBuilding: 'muster' },
        { id: 'inf_ultimate_para', name: 'Airborne Division', desc: 'Ultimate active: drop 10 elite infantry anywhere.', ability: { kind: 'paradrop', cooldown: 140, count: 10, elite: true } },
      ],
    },
  },
  air: {
    name: 'Air General',
    title: 'Air Superiority',
    desc: 'Helicopters, strike jets, bombers and drone warfare.',
    auraBuilding: 'airfield',
    skills: {
      2: [
        { id: 'air_rotors', name: 'Rotor Tuning', desc: 'Air units +20% speed.', mods: { speed: { air: 1.2 } } },
        { id: 'air_weapons', name: 'Precision Munitions', desc: 'Air units +20% damage.', mods: { damage: { air: 1.2 } } },
        { id: 'air_uav', name: 'Drone Wing', desc: 'Active: launch a UAV at a target point.', ability: { kind: 'spawn_uav', cooldown: 45 } },
      ],
      3: [
        { id: 'air_strike', name: 'Close Air Support', desc: 'Active: airstrike on an area.', ability: { kind: 'barrage', cooldown: 80, radius: 3, damage: 380, shells: 5 } },
        { id: 'air_plating', name: 'Composite Airframes', desc: 'Air units +30% HP.', mods: { hp: { air: 1.3 } } },
        { id: 'air_sensors', name: 'AWACS Sensors', desc: 'Air units +2 sight; UAV autopilot enabled.', mods: { sight: { air: 2 } }, grants: ['uav_ai'] },
      ],
      4: [
        { id: 'air_logistics', name: 'Air Logistics', desc: 'Air units cost 20% less, build 25% faster.', mods: { cost: { air: 0.8 }, build: 1.25 } },
        { id: 'air_supply', name: 'Supply Drop', desc: 'Active: +$1,500 immediately.', ability: { kind: 'supply', cooldown: 120, amount: 1500 } },
        { id: 'air_flak', name: 'Flak Screen', desc: 'Your AA and missile damage vs air +40%.', mods: { damageVsAir: 1.4 } },
      ],
      5: [
        { id: 'air_ultimate_dominance', name: 'Sky Dominance', desc: 'Ultimate: air units +30% damage/HP/speed while you own an Airfield.', mods: { damage: { air: 1.3 }, hp: { air: 1.3 }, speed: { air: 1.3 } }, requiresBuilding: 'airfield' },
        { id: 'air_ultimate_bombers', name: 'Bomber Fleet', desc: 'Ultimate active: carpet bombing of an area.', ability: { kind: 'barrage', cooldown: 130, radius: 5, damage: 650, shells: 9 } },
      ],
    },
  },
  naval: {
    name: 'Naval General',
    title: 'Master of the Seas',
    desc: 'Warships and amphibious assault — with a full land army on dry maps.',
    auraBuilding: 'fleetcommand',
    skills: {
      2: [
        { id: 'nav_hull', name: 'Reinforced Hulls', desc: 'Ships +25% HP.', mods: { hp: { ships: 1.25 } } },
        { id: 'nav_guns', name: 'Naval Gunnery', desc: 'Ships +20% damage.', mods: { damage: { ships: 1.2 } } },
        { id: 'nav_supply', name: 'Salvage Crews', desc: 'Active: +$1,500 immediately.', ability: { kind: 'supply', cooldown: 120, amount: 1500 } },
      ],
      3: [
        { id: 'nav_bombard', name: 'Naval Bombardment', desc: 'Active: offshore guns strike a shore area.', ability: { kind: 'barrage', cooldown: 85, radius: 3.5, damage: 360, shells: 6 } },
        { id: 'nav_landing', name: 'Amphibious Landing', desc: 'Active: an Amphibious APC full of Riflemen lands at a shore point.', ability: { kind: 'landing', cooldown: 110 } },
        { id: 'nav_sonar', name: 'Advanced Sonar', desc: 'Ships +2 sight and +1 range.', mods: { sight: { ships: 2 }, range: { ships: 1 } } },
      ],
      4: [
        { id: 'nav_flotilla', name: 'Flotilla Tactics', desc: 'Ships +20% speed, cost 15% less.', mods: { speed: { ships: 1.2 }, cost: { ships: 0.85 } } },
        { id: 'nav_scan', name: 'Coastal Scan', desc: 'Active: reveal an area for 15 s.', ability: { kind: 'scan', cooldown: 60, radius: 11, time: 15 } },
        { id: 'nav_ground', name: 'Marine Corps', desc: 'Your land vehicles +15% damage (the Naval general fights anywhere).', mods: { damage: { vehicles: 1.15 } } },
      ],
      5: [
        { id: 'nav_ultimate_fleet', name: 'Grand Fleet', desc: 'Ultimate: ships +30% damage/HP while you own Fleet Command.', mods: { damage: { ships: 1.3 }, hp: { ships: 1.3 } }, requiresBuilding: 'fleetcommand' },
        { id: 'nav_ultimate_onslaught', name: 'Total Onslaught', desc: 'Ultimate active: devastating naval bombardment anywhere.', ability: { kind: 'barrage', cooldown: 130, radius: 5, damage: 700, shells: 9 } },
      ],
    },
  },
  specops: {
    name: 'Spec-Ops General',
    title: 'Ghost Warfare',
    desc: 'Stealth, sabotage, EMP and precision strikes.',
    auraBuilding: 'blacksite',
    skills: {
      2: [
        { id: 'spec_cloak', name: 'Cloaking Field', desc: 'Active: your infantry are cloaked for 20 s.', ability: { kind: 'cloak', cooldown: 70, time: 20, infantryOnly: true } },
        { id: 'spec_snipers', name: 'Longshot Training', desc: 'Snipers and Ghosts +25% damage, +1 range.', mods: { damage: { infantry: 1.12 }, range: { infantry: 1 } } },
        { id: 'spec_supply', name: 'Black Budget', desc: 'Active: +$1,500 immediately.', ability: { kind: 'supply', cooldown: 120, amount: 1500 } },
      ],
      3: [
        { id: 'spec_emp', name: 'EMP Strike', desc: 'Active: disable enemy units and buildings in an area for 6 s.', ability: { kind: 'emp', cooldown: 90, radius: 4, time: 6 } },
        { id: 'spec_stealth', name: 'Adaptive Camo', desc: 'All your infantry are cloaked while stationary.', mods: { stealthIdle: true } },
        { id: 'spec_sabotage', name: 'Sabotage', desc: 'Engineers capture 50% faster and repair at double speed.', mods: { captureSpeed: 1.5 } },
      ],
      4: [
        { id: 'spec_assassin', name: 'Assassination', desc: 'Active: precision strike kills infantry in an area.', ability: { kind: 'snipe', cooldown: 55, radius: 2.5, damage: 400 } },
        { id: 'spec_scan', name: 'Signals Intelligence', desc: 'Active: reveal an area for 18 s.', ability: { kind: 'scan', cooldown: 60, radius: 12, time: 18 } },
        { id: 'spec_blade', name: 'Silent Blades', desc: 'Cloaked units deal +30% damage.', mods: { damage: { infantry: 1.15 }, speed: { infantry: 1.15 } } },
      ],
      5: [
        { id: 'spec_ultimate_phantom', name: 'Phantom Army', desc: 'Ultimate: all infantry permanently cloaked (detection still applies).', mods: { permanentCloak: true } },
        { id: 'spec_ultimate_emp', name: 'ION Storm', desc: 'Ultimate active: huge EMP shutdown over an area.', ability: { kind: 'emp', cooldown: 140, radius: 7, time: 10 } },
      ],
    },
  },
};

export const GENERAL_IDS = Object.keys(GENERALS);
export const isGeneral = (id) => typeof id === 'string' && Object.hasOwn(GENERALS, id);
export const generalOf = (p) => GENERALS[p?.general] || GENERALS.tank;

/** Skill choices offered when reaching `level` (array of skill objects). */
export const choicesAt = (generalId, level) => GENERALS[generalId]?.skills?.[level] || [];

/** All skill definitions of a general, flattened. */
export const allSkills = (generalId) => Object.values(GENERALS[generalId]?.skills || {}).flat();

export function skillById(generalId, skillId) {
  return allSkills(generalId).find((s) => s.id === skillId) || null;
}
