// Building definitions. `size` is the footprint in tiles. `dock` lists tile
// offsets (relative to the top-left corner) kept clear for unit exits.

export const BUILDINGS = {
  cyard: {
    name: 'Construction Yard', size: [3, 3], cost: 3000, time: 30, hp: 3000, power: 0, sight: 9,
    requires: [], buildable: false,
    desc: 'Heart of your base. Constructs all structures.',
  },
  power: {
    name: 'Power Plant', size: [2, 2], cost: 300, time: 6, hp: 700, power: 100, sight: 5,
    requires: ['cyard'], category: 'structure',
    desc: 'Supplies +100 power. Low power slows production.',
  },
  refinery: {
    name: 'Ore Refinery', size: [3, 3], cost: 2000, time: 14, hp: 1200, power: -30, sight: 6,
    requires: ['power'], category: 'structure', freeUnit: 'harvester',
    dock: [[0, 3], [1, 3], [2, 3]],
    desc: 'Processes ore into credits. Comes with a free Harvester.',
  },
  barracks: {
    name: 'Barracks', size: [2, 2], cost: 500, time: 8, hp: 900, power: -20, sight: 6,
    requires: ['power'], category: 'structure', dock: [[0, 2], [1, 2]],
    desc: 'Trains infantry.',
  },
  factory: {
    name: 'War Factory', size: [3, 3], cost: 2000, time: 16, hp: 1500, power: -40, sight: 6,
    requires: ['refinery'], category: 'structure', dock: [[1, 3]],
    desc: 'Builds vehicles.',
  },
  tech: {
    name: 'Radar Center', size: [2, 2], cost: 1500, time: 16, hp: 900, power: -50, sight: 13,
    lowPowerSight: 5, requires: ['factory'], category: 'structure',
    desc: 'Unlocks Artillery, Mammoth, MCV, Missile Turret and the Silo. Sees far while powered.',
  },
  silo: {
    name: 'Nuclear Silo', size: [3, 3], cost: 3000, time: 30, hp: 1200, power: -80, sight: 5,
    requires: ['tech'], category: 'structure', superweapon: true,
    desc: 'Charges a nuclear missile. Your enemies can see the countdown.',
  },
  turret: {
    name: 'Gun Turret', size: [1, 1], cost: 600, time: 7, hp: 600, power: -10, sight: 7,
    requires: ['barracks'], category: 'defense', weapon: 'turretGun',
    desc: 'Automated machine gun. Excellent against infantry.',
  },
  missile: {
    name: 'Missile Turret', size: [1, 1], cost: 1000, time: 10, hp: 600, power: -30, sight: 8,
    requires: ['tech'], category: 'defense', weapon: 'turretMissile', needsPower: true,
    desc: 'Anti-armour missiles. Offline when power is low.',
  },
  // --- v2 player buildings ---
  lab: {
    name: 'Research Lab', size: [2, 2], cost: 1800, time: 16, hp: 1000, power: -60, sight: 6,
    requires: ['tech'], category: 'structure',
    desc: 'Research upgrades: armour, damage, speed, sensors and general-specific technology.',
  },
  airfield: {
    name: 'Airfield', size: [3, 3], cost: 1800, time: 16, hp: 1200, power: -50, sight: 7,
    requires: ['factory'], category: 'structure', dock: [[1, 3]],
    desc: 'Produces helicopters, jets and UAV drones.',
  },
  port: {
    name: 'Port / Shipyard', size: [3, 2], cost: 2000, time: 18, hp: 1300, power: -40, sight: 7,
    requires: ['factory'], category: 'structure', needsWater: true,
    desc: 'Builds warships. Must be placed next to water; ships launch into the nearest water.',
  },
  bunker: {
    name: 'Bunker', size: [2, 2], cost: 800, time: 10, hp: 1800, power: 0, sight: 7,
    requires: ['barracks'], category: 'defense', garrison: 5,
    desc: 'Garrison up to 5 infantry (right-click). They fire from inside, protected by concrete.',
  },
  foundry: {
    name: 'Tank Foundry', size: [2, 2], cost: 1400, time: 14, hp: 1000, power: -40, sight: 5,
    requires: ['factory'], category: 'structure', general: 'tank', aura: 'vehicles',
    desc: 'Tank-General aura building: vehicles gain armour and hit harder.',
  },
  muster: {
    name: 'Muster Hall', size: [2, 2], cost: 1000, time: 12, hp: 900, power: -30, sight: 6,
    requires: ['barracks'], category: 'structure', general: 'infantry', aura: 'infantry',
    desc: 'Infantry-General aura building: infantry gain damage and speed.',
  },
  blacksite: {
    name: 'Blacksite', size: [2, 2], cost: 1600, time: 15, hp: 900, power: -50, sight: 8,
    requires: ['tech'], category: 'structure', general: 'specops', aura: 'stealth',
    desc: 'Spec-Ops aura building: your infantry stay cloaked near your base network.',
  },
  fleetcommand: {
    name: 'Fleet Command', size: [3, 2], cost: 1600, time: 15, hp: 1200, power: -50, sight: 8,
    requires: ['port'], category: 'structure', general: 'naval', aura: 'ships',
    desc: 'Naval-General aura building: warships gain range and armour.',
  },
  // --- v2 neutral (capturable) buildings: never directly buildable ---
  derrick: {
    name: 'Oil Derrick', size: [2, 2], cost: 0, time: 0, hp: 800, power: 0, sight: 4,
    requires: [], category: 'neutral', buildable: false, neutral: true, income: 25,
    desc: 'Neutral. Capture with an Engineer for steady income ($25/s).',
  },
  specbarracks: {
    name: 'Spec-Ops Barracks', size: [2, 2], cost: 0, time: 0, hp: 900, power: 0, sight: 5,
    requires: [], category: 'neutral', buildable: false, neutral: true,
    desc: 'Neutral. Capture it to train Commandos.',
  },
  neutralradar: {
    name: 'Radar Station', size: [2, 2], cost: 0, time: 0, hp: 800, power: 0, sight: 13,
    requires: [], category: 'neutral', buildable: false, neutral: true, grantsScan: true,
    desc: 'Neutral. Capture it to use the Radar Scan ability anywhere.',
  },
  repairdepot: {
    name: 'Repair Depot', size: [2, 2], cost: 0, time: 0, hp: 1000, power: 0, sight: 5,
    requires: [], category: 'neutral', buildable: false, neutral: true, repairAura: 4,
    desc: 'Neutral. Repairs nearby friendly units automatically.',
  },
  watchtower: {
    name: 'Watchtower', size: [1, 1], cost: 0, time: 0, hp: 600, power: 0, sight: 15,
    requires: [], category: 'neutral', buildable: false, neutral: true,
    desc: 'Neutral sensor tower with huge vision.',
  },
  ruin1: { name: 'Ruins', size: [1, 1], cost: 0, time: 0, hp: 1, power: 0, sight: 2, requires: [], category: 'neutral', buildable: false, neutral: true, ruin: true, desc: 'Destroyed neutral site. An Engineer can capture it to restore the building.' },
  ruin2: { name: 'Ruins', size: [2, 2], cost: 0, time: 0, hp: 1, power: 0, sight: 2, requires: [], category: 'neutral', buildable: false, neutral: true, ruin: true, desc: 'Destroyed neutral site. An Engineer can capture it to restore the building.' },
  ruin3: { name: 'Ruins', size: [3, 2], cost: 0, time: 0, hp: 1, power: 0, sight: 2, requires: [], category: 'neutral', buildable: false, neutral: true, ruin: true, desc: 'Destroyed neutral site. An Engineer can capture it to restore the building.' },
};

export const BUILDING_TYPES = [
  'cyard', 'power', 'refinery', 'barracks', 'factory', 'tech', 'silo', 'turret', 'missile',
  'lab', 'airfield', 'port', 'bunker', 'foundry', 'muster', 'blacksite', 'fleetcommand',
  'derrick', 'specbarracks', 'neutralradar', 'repairdepot', 'watchtower', 'ruin1', 'ruin2', 'ruin3',
];
