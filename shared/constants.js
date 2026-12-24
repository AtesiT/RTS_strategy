// Constants shared by the server (simulation) and the client (rendering/UI).

export const GAME_TITLE = 'DUSTFRONT';

export const TICK_RATE = 20;
export const DT = 1 / TICK_RATE;

/** Art pixels per map tile. All client sprite coordinates use this unit. */
export const TILE = 24;
export const MAP_SIZE = 128;

export const MAX_PLAYERS = 8;
export const MAX_HUMANS = 8;
export const MAX_BOTS = 8;
export const DEFAULT_BOTS = 2;
export const MAP_KINDS = ['desert', 'winter', 'forest'];

/** XP required to reach each level (index = level - 1). */
export const XP_LEVELS = [0, 120, 300, 600, 1000];
export const XP_PER_LEVEL = XP_LEVELS;

export const CREDIT_OPTIONS = [3000, 5000, 10000];
export const DEFAULT_CREDITS = 5000;

export const SUPERWEAPON = Object.freeze({
  chargeOptions: [90, 180, 300],
  defaultCharge: 180,
  warningTime: 10, // seconds between launch and impact
  radius: 6.5, // tiles
  centerDamage: 2400,
  edgeDamage: 600,
  radiationTime: 8,
  radiationDps: 12,
  radiationRadius: 4.5,
});

export const LOW_POWER_FACTOR = 0.5;
/** Max tile gap between a new building and an existing building of the same owner. */
export const BUILD_RADIUS = 5;
/** Seconds a freshly placed building takes to rise before it works. */
export const CONSTRUCTION_TIME = 3;
export const SELL_REFUND = 0.5;
export const REPAIR_RATE = 0.025; // fraction of max HP per second
export const REPAIR_COST_RATIO = 0.35; // fraction of build cost to repair from 0 to full

export const HARVEST = Object.freeze({ capacity: 700, rate: 75, unloadTime: 2.5 });
export const ORE_REGROW_PER_SECOND = 32; // per field

export const TERRAIN = Object.freeze({
  SAND: 0,
  DUNE: 1,
  CRACKED: 2,
  GRAVEL: 3,
  RIDGE: 4,
  ROCK: 5,
  CACTUS: 6,
  MINE: 7,
  WATER: 8,
  SNOW: 9,
  HILL: 10,
  FOREST: 11,
  GRASS: 12,
});

/** Resource kinds found on harvestable tiles. */
export const RESOURCE = Object.freeze({ ORE: 0, GREEN: 1, BLUE: 2 });
/** Credits paid per unit of cargo mined, by resource kind. */
export const RESOURCE_VALUE = [1, 1, 3];
/** Ore regrowth per second, by resource kind of the field. */
export const RESOURCE_REGROW = [32, 64, 18];

export const GRASS = TERRAIN.GRASS;
export const isPassableTerrain = (t) =>
  t === TERRAIN.SAND || t === TERRAIN.DUNE || t === TERRAIN.CRACKED || t === TERRAIN.GRAVEL ||
  t === TERRAIN.SNOW || t === TERRAIN.HILL || t === TERRAIN.GRASS;
export const isWaterTerrain = (t) => t === TERRAIN.WATER;
export const blocksSight = (t) => t === TERRAIN.RIDGE || t === TERRAIN.ROCK || t === TERRAIN.FOREST;

/** Entity state bit flags sent in snapshots. */
export const FLAG = Object.freeze({
  MOVING: 1,
  CONSTRUCTING: 2,
  HARVESTING: 4,
  UNLOADING: 8,
  REPAIRING: 16,
  UNPOWERED: 32,
  CARRYING: 64,
  READY: 128, // superweapon ready (silo)
  DISABLED: 256, // EMP'd / offline
  STEALTH: 512, // cloaked (allies only care)
});

/** Human-readable unit activity, indexed by the order code in snapshots. */
export const ORDER_LABELS = [
  'Idle',
  'Moving',
  'Attack-moving',
  'Attacking',
  'Harvesting',
  'Returning cargo',
  'Unloading',
  'Capturing',
  'Deploying',
  'Seeking ore',
  'Waiting for refinery',
];

export const ORDER_CODE = Object.freeze({
  IDLE: 0,
  MOVE: 1,
  AMOVE: 2,
  ATTACK: 3,
  HARVEST: 4,
  RETURN: 5,
  UNLOAD: 6,
  CAPTURE: 7,
  DEPLOY: 8,
  SEEK: 9,
  WAIT: 10,
  LOAD: 11,
  GARRISON: 12,
});

/** Player slot colours: humans first, then bots. */
export const PLAYER_COLORS = [
  { name: 'Blue', hex: '#3b7ddd' },
  { name: 'Green', hex: '#3fae55' },
  { name: 'Red', hex: '#d6453b' },
  { name: 'Orange', hex: '#e8871e' },
  { name: 'Purple', hex: '#9b59d0' },
  { name: 'Pink', hex: '#d65a9c' },
  { name: 'Teal', hex: '#17b6a7' },
  { name: 'Yellow', hex: '#e8d13c' },
  { name: 'Neutral', hex: '#8a8378' },
];
export const NEUTRAL_COLOR = 8;
export const humanColor = (i) => i;
export const botColor = (i) => 2 + i;
