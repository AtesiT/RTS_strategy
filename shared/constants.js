// Constants shared by the server (simulation) and the client (rendering/UI).

export const GAME_TITLE = 'DUSTFRONT';

export const TICK_RATE = 20;
export const DT = 1 / TICK_RATE;

/** Art pixels per map tile. All client sprite coordinates use this unit. */
export const TILE = 24;
export const MAP_SIZE = 128;

export const MAX_HUMANS = 2;
export const MAX_BOTS = 4;
export const DEFAULT_BOTS = 2;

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
});

export const isPassableTerrain = (t) => t <= TERRAIN.GRAVEL;
export const blocksSight = (t) => t === TERRAIN.RIDGE || t === TERRAIN.ROCK;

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
});

/** Player slot colours: humans first, then bots. */
export const PLAYER_COLORS = [
  { name: 'Blue', hex: '#3b7ddd' },
  { name: 'Green', hex: '#3fae55' },
  { name: 'Red', hex: '#d6453b' },
  { name: 'Orange', hex: '#e8871e' },
  { name: 'Purple', hex: '#9b59d0' },
  { name: 'Pink', hex: '#d65a9c' },
];
export const humanColor = (i) => i; // 0, 1
export const botColor = (i) => 2 + i; // 2..5
