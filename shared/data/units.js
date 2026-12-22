// Unit definitions. `time` is build time in seconds, `speed` in tiles/s,
// `sight` and `radius` in tiles.

export const UNITS = {
  rifle: {
    name: 'Rifleman', kind: 'infantry', cost: 150, time: 4, hp: 90, armor: 'infantry',
    speed: 1.7, sight: 6, radius: 0.28, weapon: 'rifle',
    producer: 'barracks', requires: ['barracks'],
    desc: 'Cheap line infantry. Strong against other infantry.',
  },
  rocket: {
    name: 'Rocket Trooper', kind: 'infantry', cost: 300, time: 6, hp: 75, armor: 'infantry',
    speed: 1.5, sight: 6, radius: 0.28, weapon: 'bazooka',
    producer: 'barracks', requires: ['barracks'],
    desc: 'Anti-vehicle rockets. Weak against infantry.',
  },
  engineer: {
    name: 'Engineer', kind: 'infantry', cost: 500, time: 8, hp: 60, armor: 'infantry',
    speed: 1.6, sight: 9, radius: 0.28, weapon: null, captures: true,
    producer: 'barracks', requires: ['barracks'],
    desc: 'Unarmed scout. Captures enemy buildings and repairs friendly ones.',
  },
  harvester: {
    name: 'Ore Harvester', kind: 'vehicle', cost: 1000, time: 12, hp: 800, armor: 'heavy',
    speed: 1.9, sight: 5, radius: 0.55, weapon: null, harvests: true, crusher: true,
    producer: 'factory', altProducer: 'refinery', requires: ['refinery'],
    desc: 'Gathers ore and delivers it to a refinery.',
  },
  buggy: {
    name: 'Scout Buggy', kind: 'vehicle', cost: 450, time: 5, hp: 240, armor: 'light',
    speed: 4.0, sight: 9, radius: 0.42, weapon: 'mg', turret: true,
    producer: 'factory', requires: ['factory'],
    desc: 'Very fast, long sight. Shreds infantry and raids harvesters.',
  },
  tank: {
    name: 'Battle Tank', kind: 'vehicle', cost: 900, time: 10, hp: 550, armor: 'heavy',
    speed: 2.4, sight: 7, radius: 0.5, weapon: 'cannon', turret: true, crusher: true,
    producer: 'factory', requires: ['factory'],
    desc: 'Main battle tank. Beats light vehicles and crushes infantry.',
  },
  artillery: {
    name: 'Artillery', kind: 'vehicle', cost: 1100, time: 12, hp: 220, armor: 'light',
    speed: 1.7, sight: 6, radius: 0.48, weapon: 'howitzer',
    producer: 'factory', requires: ['factory', 'tech'],
    desc: 'Long-range siege gun with splash damage. Fires over ridges. Fragile.',
  },
  heavy: {
    name: 'Mammoth Tank', kind: 'vehicle', cost: 2200, time: 20, hp: 1300, armor: 'heavy',
    speed: 1.5, sight: 7, radius: 0.68, weapon: 'twinCannon', turret: true, crusher: true,
    selfHeal: 0.5,
    producer: 'factory', requires: ['factory', 'tech'],
    desc: 'Twin-cannon behemoth that repairs itself to half health. Fears rocket swarms.',
  },
  mcv: {
    name: 'MCV', kind: 'vehicle', cost: 3000, time: 25, hp: 1200, armor: 'heavy',
    speed: 1.4, sight: 6, radius: 0.75, weapon: null, deploysTo: 'cyard', crusher: true,
    producer: 'factory', requires: ['factory', 'tech'],
    desc: 'Mobile Construction Vehicle. Deploy (U) into a new Construction Yard.',
  },
};

/** Stable ordering used for compact network codes and UI layout. */
export const UNIT_TYPES = ['rifle', 'rocket', 'engineer', 'harvester', 'buggy', 'tank', 'artillery', 'heavy', 'mcv'];
