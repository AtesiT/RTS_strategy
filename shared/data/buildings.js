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
};

export const BUILDING_TYPES = ['cyard', 'power', 'refinery', 'barracks', 'factory', 'tech', 'silo', 'turret', 'missile'];
