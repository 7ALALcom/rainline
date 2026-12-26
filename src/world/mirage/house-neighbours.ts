export type Spot = readonly [number, number];

interface Neighbour {
  readonly row: number;
  readonly away: number;
}

export function houseNeighbours(places: readonly Spot[], reach: number): readonly (readonly Neighbour[])[] {
  const cells = new Map<string, number[]>(), neighbours = places.map((): Neighbour[] => []);
  places.forEach(([x, z], row) => {
    const column = Math.floor(x / reach), line = Math.floor(z / reach);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const rows = cells.get(`${column + dx},${line + dz}`);
      if (!rows) continue;
      for (const other of rows) {
        const place = places[other];
        if (!place) continue;
        const away = Math.hypot(place[0] - x, place[1] - z);
        if (away < reach) {
          neighbours[row]?.push({ row: other, away });
          neighbours[other]?.push({ row, away });
        }
      }
    }
    const key = `${column},${line}`, cell = cells.get(key);
    if (cell) cell.push(row);
    else cells.set(key, [row]);
  });
  for (const rows of neighbours) rows.sort((a, b) => a.row - b.row);
  return neighbours;
}
