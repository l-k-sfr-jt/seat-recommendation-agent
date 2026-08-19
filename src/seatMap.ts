import type { CabinClass, Seat, SeatMap, SeatColumnType } from "./types.js";

export interface GenerateSeatMapOptions {
  id: string;
  rows: number;
  /** Column letters left to right, e.g. ["A","B","C","D","E","F"] */
  columns: string[];
  /** Column letters that count as window seats */
  windowColumns: string[];
  /** Column letters that count as aisle seats */
  aisleColumns: string[];
  cabinClass?: CabinClass;
  basePrice?: number;
  exitRows?: number[];
  extraLegroomRows?: number[];
  restroomAdjacentRows?: number[];
  galleyAdjacentRows?: number[];
  wheelchairAccessibleRows?: number[];
  unavailableSeatIds?: string[];
}

/**
 * Builds a simple grid seat map. Useful for tests, demos, and as a starting
 * point for adapting a real inventory feed into the agent's Seat shape.
 */
export function generateSeatMap(options: GenerateSeatMapOptions): SeatMap {
  const {
    id,
    rows,
    columns,
    windowColumns,
    aisleColumns,
    cabinClass = "economy",
    basePrice = 50,
    exitRows = [],
    extraLegroomRows = [],
    restroomAdjacentRows = [],
    galleyAdjacentRows = [],
    wheelchairAccessibleRows = [],
    unavailableSeatIds = [],
  } = options;

  const seats: Seat[] = [];
  for (let row = 1; row <= rows; row++) {
    for (const column of columns) {
      const id = `${row}${column}`;
      const columnType: SeatColumnType = windowColumns.includes(column)
        ? "window"
        : aisleColumns.includes(column)
          ? "aisle"
          : "middle";
      const isExitRow = exitRows.includes(row);
      const extraLegroom = extraLegroomRows.includes(row);

      seats.push({
        id,
        row,
        column,
        columnType,
        cabinClass,
        available: !unavailableSeatIds.includes(id),
        price: basePrice + (isExitRow || extraLegroom ? 20 : 0),
        extraLegroom,
        isExitRow,
        nearRestroom: restroomAdjacentRows.includes(row),
        nearGalley: galleyAdjacentRows.includes(row),
        wheelchairAccessible: wheelchairAccessibleRows.includes(row),
      });
    }
  }

  return { id, seats };
}
