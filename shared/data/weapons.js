// Weapon definitions. Ranges in tiles, reload in seconds, projectile speed in
// tiles/s (0 = hitscan).

export const WEAPONS = {
  rifle: { type: 'bullet', damage: 9, reload: 0.55, range: 4.5, speed: 0 },
  bazooka: { type: 'rocket', damage: 55, reload: 2.4, range: 5.5, speed: 8, homing: true },
  mg: { type: 'bullet', damage: 12, reload: 0.3, range: 4.5, speed: 0 },
  cannon: { type: 'shell', damage: 65, reload: 1.8, range: 5, speed: 16, splash: 0.35 },
  howitzer: {
    type: 'explosive', damage: 100, reload: 3.8, range: 10, minRange: 3,
    speed: 7, splash: 1.5, arc: true, indirect: true,
  },
  twinCannon: { type: 'shell', damage: 60, reload: 2.0, range: 5.5, speed: 16, splash: 0.4, burst: 2, burstDelay: 0.15 },
  turretGun: { type: 'bullet', damage: 14, reload: 0.25, range: 5.5, speed: 0 },
  turretMissile: { type: 'rocket', damage: 80, reload: 2.2, range: 7, speed: 10, homing: true },
};

/** Damage multiplier by weapon type and target armour class. */
export const DAMAGE_TABLE = {
  bullet: { infantry: 1.0, light: 0.55, heavy: 0.15, building: 0.2 },
  rocket: { infantry: 0.3, light: 1.0, heavy: 1.0, building: 0.7 },
  shell: { infantry: 0.35, light: 1.0, heavy: 0.85, building: 0.75 },
  explosive: { infantry: 1.0, light: 0.7, heavy: 0.45, building: 1.4 },
  nuke: { infantry: 1.0, light: 1.0, heavy: 0.85, building: 1.0 },
};
