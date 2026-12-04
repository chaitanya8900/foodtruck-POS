export interface PositionedItem {
  id: string;
  name: string;
  position: number;
}

export function resolvePositions(items: PositionedItem[], edits: Record<string, string>) {
  const positions: Record<string, number> = {};
  const reserved = new Map<number, string>();
  const unchanged = items.filter(item => edits[item.id] === undefined && item.position > 0)
    .sort((a, b) => a.position - b.position);

  for (const item of items) {
    positions[item.id] = 0;
    const input = edits[item.id];
    if (input === undefined || input === '') continue;
    const target = Number(input);
    if (!/^\d+$/.test(input) || !Number.isSafeInteger(target) || target < 1) {
      throw new Error(`Enter a whole number starting at 1 for ${item.name}, or clear its position.`);
    }
    if (reserved.has(target)) {
      throw new Error(`${reserved.get(target)} and ${item.name} are both set to position ${target}. Give each item a different position before saving.`);
    }
    reserved.set(target, item.name);
    positions[item.id] = target;
  }

  const count = reserved.size + unchanged.length;
  for (const [position, name] of reserved) {
    if (position > count) throw new Error(`${name} is set to position ${position}, but only ${count} items have positions. Choose a position between 1 and ${count}.`);
  }

  // Fill the spaces around the requested moves in the original relative order.
  let next = 1;
  for (const item of unchanged) {
    while (reserved.has(next)) next++;
    positions[item.id] = next++;
  }
  return positions;
}
