import type { Room } from '../../shared/services/campus';

export function floorInventory(rooms: Room[], registered?: number[]) {
  const floors = new Map<number, Room[]>(registered?.map(number => [number, []]));
  for (const room of rooms) {
    const items = floors.get(room.piso);
    if (items) items.push(room);
    else floors.set(room.piso, [room]);
  }
  return [...floors].sort(([a], [b]) => a - b).map(([number, items]) => ({ number, rooms: items }));
}
