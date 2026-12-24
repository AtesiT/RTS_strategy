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
  // --- v2: transports, specialists, air and naval ---
  apc: {
    name: 'APC Transport', kind: 'vehicle', cost: 650, time: 8, hp: 420, armor: 'light',
    speed: 3.2, sight: 7, radius: 0.48, weapon: 'mg', turret: true, transport: 5,
    producer: 'factory', requires: ['factory'],
    desc: 'Armoured personnel carrier. Load up to 5 infantry (right-click), unload with the Unload command. Passengers cannot fire until they disembark.',
  },
  sniper: {
    name: 'Sniper', kind: 'infantry', cost: 550, time: 9, hp: 70, armor: 'infantry',
    speed: 1.6, sight: 9, radius: 0.28, weapon: 'sniperRifle',
    producer: 'barracks', requires: ['barracks', 'tech'],
    desc: 'Very long range precision rifle. Deadly vs infantry, helpless up close.',
  },
  guardsman: {
    name: 'Guardsman', kind: 'infantry', cost: 320, time: 6, hp: 170, armor: 'infantry',
    speed: 1.6, sight: 6, radius: 0.3, weapon: 'mg',
    producer: 'barracks', requires: ['barracks', 'tech'], general: 'infantry',
    desc: 'Elite Infantry-General shock trooper with a heavy machine gun.',
  },
  commando: {
    name: 'Commando', kind: 'infantry', cost: 900, time: 12, hp: 160, armor: 'infantry',
    speed: 1.9, sight: 8, radius: 0.3, weapon: 'bazooka', captures: true,
    producer: 'specbarracks', requires: ['specbarracks'],
    desc: 'Elite captured-barracks reward: captures buildings and fights armour.',
  },
  ghost: {
    name: 'Ghost', kind: 'infantry', cost: 800, time: 10, hp: 85, armor: 'infantry',
    speed: 1.8, sight: 9, radius: 0.28, weapon: 'sniperRifle', stealth: true,
    producer: 'barracks', requires: ['barracks', 'tech'], general: 'specops',
    desc: 'Spec-Ops cloaked sniper. Undetectable unless enemies get very close.',
  },
  heli: {
    name: 'Attack Helicopter', kind: 'air', domain: 'air', cost: 1400, time: 12, hp: 380, armor: 'air',
    speed: 3.4, sight: 8, radius: 0.5, weapon: 'heliGun', turret: true, canHitAir: false,
    producer: 'airfield', requires: ['airfield'],
    desc: 'Gunship that hovers over terrain. Strong vs ground, vulnerable to AA and missiles.',
  },
  jet: {
    name: 'Strike Jet', kind: 'air', domain: 'air', cost: 1600, time: 14, hp: 260, armor: 'air',
    speed: 6.5, sight: 7, radius: 0.42, weapon: 'jetStrike', canHitAir: false,
    producer: 'airfield', requires: ['airfield', 'tech'],
    desc: 'Very fast rocket strike aircraft. Devastating hit, long reload between runs.',
  },
  bomber: {
    name: 'Stealth Bomber', kind: 'air', domain: 'air', cost: 2600, time: 20, hp: 340, armor: 'air',
    speed: 4.2, sight: 6, radius: 0.55, weapon: 'bomberRun', canHitAir: false,
    producer: 'airfield', requires: ['airfield', 'lab'], general: 'air',
    desc: 'Air-General heavy bomber with a huge splash payload. Slow to reload.',
  },
  uav: {
    name: 'UAV Drone', kind: 'air', domain: 'air', cost: 350, time: 5, hp: 120, armor: 'air',
    speed: 5.0, sight: 12, radius: 0.3, weapon: null,
    producer: 'airfield', requires: ['airfield', 'tech'],
    desc: 'Unarmed scout drone with excellent vision. Click it and order it anywhere. Upgrade it for autopilot.',
  },
  gunboat: {
    name: 'Gunboat', kind: 'naval', domain: 'water', cost: 900, time: 10, hp: 520, armor: 'ship',
    speed: 3.0, sight: 8, radius: 0.55, weapon: 'navalGun', turret: true,
    producer: 'port', requires: ['port'],
    desc: 'Fast patrol boat. Shells ground targets and duels other ships.',
  },
  destroyer: {
    name: 'Destroyer', kind: 'naval', domain: 'water', cost: 2100, time: 18, hp: 1100, armor: 'ship',
    speed: 2.2, sight: 9, radius: 0.72, weapon: 'shipMissile', turret: true, canHitAir: true,
    producer: 'port', requires: ['port', 'tech'],
    desc: 'Heavy warship with long-range missiles. Threatens ships, shore and aircraft.',
  },
  amphib: {
    name: 'Amphibious APC', kind: 'vehicle', domain: 'amphibious', cost: 950, time: 10, hp: 560, armor: 'light',
    speed: 2.6, sight: 7, radius: 0.5, weapon: 'mg', turret: true, transport: 5,
    producer: 'port', altProducer: 'factory', requires: ['factory'], general: 'naval',
    desc: 'Naval-General vehicle that swims and carries 5 infantry over land or water.',
  },
  panther: {
    name: 'Panther Tank', kind: 'vehicle', cost: 1800, time: 16, hp: 950, armor: 'heavy',
    speed: 2.2, sight: 7, radius: 0.55, weapon: 'twinCannon', turret: true, crusher: true,
    producer: 'factory', requires: ['factory', 'tech'], general: 'tank',
    desc: 'Tank-General assault tank: twin cannons, heavy plating, crushes infantry.',
  },
};

/** Stable ordering used for compact network codes and UI layout. */
export const UNIT_TYPES = [
  'rifle', 'rocket', 'engineer', 'harvester', 'buggy', 'tank', 'artillery', 'heavy', 'mcv',
  'apc', 'sniper', 'guardsman', 'commando', 'ghost', 'heli', 'jet', 'bomber', 'uav',
  'gunboat', 'destroyer', 'amphib', 'panther',
];
