// Aggregated game data plus compact type codes used on the wire.

import { UNITS, UNIT_TYPES } from './units.js';
import { BUILDINGS, BUILDING_TYPES } from './buildings.js';
import { WEAPONS, DAMAGE_TABLE } from './weapons.js';
import { GENERALS, GENERAL_IDS, generalOf, choicesAt, allSkills, skillById, CATEGORIES } from './generals.js';
import { UPGRADES, UPGRADE_IDS, upgradesFor } from './upgrades.js';

export { UNITS, UNIT_TYPES, BUILDINGS, BUILDING_TYPES, WEAPONS, DAMAGE_TABLE };
export { GENERALS, GENERAL_IDS, generalOf, choicesAt, allSkills, skillById, CATEGORIES };
export { UPGRADES, UPGRADE_IDS, upgradesFor };

/** Unit codes are 0..99, building codes 100+. */
export const typeCode = (type) => {
  const u = UNIT_TYPES.indexOf(type);
  return u >= 0 ? u : 100 + BUILDING_TYPES.indexOf(type);
};
export const typeFromCode = (code) => (code >= 100 ? BUILDING_TYPES[code - 100] : UNIT_TYPES[code]);
export const defOf = (type) => UNITS[type] || BUILDINGS[type];
export const isUnitType = (type) => Object.prototype.hasOwnProperty.call(UNITS, type);
export const isBuildingType = (type) => Object.prototype.hasOwnProperty.call(BUILDINGS, type);
