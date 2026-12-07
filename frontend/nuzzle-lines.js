export const columns = "NUZZLE";

export const boardLines = [
  ...Array.from({ length: 6 }, (_, i) => ({
    name: `Row ${i + 1}`, cells: Array.from({ length: 6 }, (_, j) => i * 6 + j),
  })),
  ...Array.from({ length: 6 }, (_, i) => ({
    name: `Column ${i + 1}`, cells: Array.from({ length: 6 }, (_, j) => j * 6 + i),
  })),
  { name: "Down-right diagonal", cells: [0, 7, 14, 21, 28, 35] },
  { name: "Down-left diagonal", cells: [5, 10, 15, 20, 25, 30] },
];

export function boardLineLabel(name) {
  return name.replace(/^(Column [1-6]) \([NUZLE]\)$/, "$1");
}

export function boardTileLabel(label) {
  return label.replace(/(\d)\s+(kg|m)\b/g, "$1$2");
}

export function matchLine(cells, candidates, available = null) {
  const occupied = new Map();
  const assign = (cell, visited) => {
    for (const id of candidates[cell]) {
      if (visited.has(id) || (available && !available.has(id))) continue;
      visited.add(id);
      if (!occupied.has(id) || assign(occupied.get(id), visited)) {
        occupied.set(id, cell);
        return true;
      }
    }
    return false;
  };
  if (!cells.every((cell) => assign(cell, new Set()))) return null;
  return Object.fromEntries([...occupied].map(([id, cell]) => [cell, id]));
}

export function matchingLines(candidates, partyIds) {
  const available = new Set(partyIds.filter(Boolean));
  if (available.size !== 6) return [];
  return boardLines.flatMap(({ name, cells }) => {
    const assignment = matchLine(cells, candidates, available);
    return assignment ? [{ name, assignment }] : [];
  });
}

export function qualifyingBoardLines(cells, partyIds) {
  return matchingLines(cells.map(({ candidates }) => candidates), partyIds);
}
