// Tunable bot parameters. Times are in seconds, values in credits of units.

export const DIFFICULTY = Object.freeze({
  easy: {
    label: 'Easy', think: 1.1, buildSpeed: 0.8, income: 1, firstAttack: 480, armyValue: 2500,
    waveGrowth: 600, maxHarvesters: 3, turrets: 1, harass: false, superweaponAt: 600, superweaponDelay: 30,
    techAt: 360,
  },
  normal: {
    label: 'Normal', think: 0.6, buildSpeed: 1, income: 1, firstAttack: 300, armyValue: 3400,
    waveGrowth: 900, maxHarvesters: 4, turrets: 2, harass: true, superweaponAt: 420, superweaponDelay: 8,
    techAt: 240,
  },
  hard: {
    label: 'Hard', think: 0.4, buildSpeed: 1.15, income: 1.1, firstAttack: 225, armyValue: 4200,
    waveGrowth: 1400, maxHarvesters: 6, turrets: 3, harass: true, superweaponAt: 330, superweaponDelay: 2,
    techAt: 180,
  },
});
