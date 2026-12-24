// Power balance per player. Low power slows production, disables powered
// defences and radar, and pauses superweapon charging.

import { EV } from '../../../shared/protocol.js';

export function updatePower(sim) {
  for (const player of sim.players) {
    let produced = 0;
    let consumed = 0;
    for (const b of sim.buildings) {
      if (b.dead || !b.built || b.owner !== player.index) continue;
      if ((b.empUntil || 0) > sim.tick && b.def.power > 0) continue; // EMP shuts plants down
      if (b.def.power > 0) produced += b.def.power;
      else consumed -= b.def.power;
    }
    const low = consumed > produced;
    if (low && !player.power.low && sim.tick > 20) sim.emit(EV.NOTICE, { player: player.index, data: ['lowPower'] });
    player.power.produced = produced;
    player.power.consumed = consumed;
    player.power.low = low;
  }
}
