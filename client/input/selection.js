// Current selection and the numbered control groups.

export class Selection {
  constructor(world) {
    this.world = world;
    this.ids = new Set();
    this.groups = Array.from({ length: 10 }, () => new Set());
    this.version = 0;
  }

  changed() {
    this.version++;
  }

  set(ids) {
    this.ids = new Set(ids);
    this.changed();
  }

  add(ids) {
    for (const id of ids) this.ids.add(id);
    this.changed();
  }

  toggle(id) {
    if (!this.ids.delete(id)) this.ids.add(id);
    this.changed();
  }

  remove(id) {
    if (this.ids.delete(id)) this.changed();
    for (const g of this.groups) g.delete(id);
  }

  clear() {
    if (!this.ids.size) return;
    this.ids.clear();
    this.changed();
  }

  has(id) {
    return this.ids.has(id);
  }

  /** Drops entities that died or vanished into the fog. */
  prune() {
    for (const id of this.ids) {
      if (!this.world.units.has(id) && !this.world.buildings.has(id)) {
        this.ids.delete(id);
        this.changed();
      }
    }
  }

  units() {
    const out = [];
    for (const id of this.ids) {
      const u = this.world.units.get(id);
      if (u) out.push(u);
    }
    return out;
  }

  ownUnits() {
    return this.units().filter((u) => u.owner === this.world.you);
  }

  buildings() {
    const out = [];
    for (const id of this.ids) {
      const b = this.world.buildings.get(id);
      if (b) out.push(b);
    }
    return out;
  }

  ownBuildings() {
    return this.buildings().filter((b) => b.owner === this.world.you);
  }

  assignGroup(n) {
    const own = [...this.ids].filter((id) => this.world.get(id)?.owner === this.world.you);
    if (own.length) this.groups[n] = new Set(own);
    return own.length;
  }

  group(n) {
    const g = this.groups[n];
    for (const id of g) if (!this.world.units.has(id) && !this.world.buildings.has(id)) g.delete(id);
    return [...g];
  }
}
