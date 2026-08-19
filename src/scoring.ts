import type { Seat, ScoringWeights, UserPreferences } from "./types.js";

export const DEFAULT_WEIGHTS: ScoringWeights = {
  seatType: 20,
  cabinPosition: 15,
  extraLegroom: 15,
  exit: 10,
  price: 15,
  restroomGalley: 10,
  avoidMiddle: 15,
};

export interface RowBounds {
  minRow: number;
  maxRow: number;
}

export interface PriceBounds {
  minPrice: number;
  maxPrice: number;
}

export function rowBounds(seats: Seat[]): RowBounds {
  const rows = seats.map((s) => s.row);
  return { minRow: Math.min(...rows), maxRow: Math.max(...rows) };
}

export function priceBounds(seats: Seat[]): PriceBounds {
  const prices = seats.map((s) => s.price);
  return { minPrice: Math.min(...prices), maxPrice: Math.max(...prices) };
}

function cabinThird(row: number, bounds: RowBounds): "front" | "middle" | "back" {
  const span = bounds.maxRow - bounds.minRow;
  if (span <= 0) return "middle";
  const fraction = (row - bounds.minRow) / span;
  if (fraction <= 1 / 3) return "front";
  if (fraction >= 2 / 3) return "back";
  return "middle";
}

export interface ScoringContext {
  rows: RowBounds;
  prices: PriceBounds;
}

export function buildScoringContext(candidates: Seat[]): ScoringContext {
  return { rows: rowBounds(candidates), prices: priceBounds(candidates) };
}

export interface AxisResult {
  /** 0..1, how well this seat satisfies the axis */
  value: number;
  weight: number;
  reason?: string;
}

/**
 * Scores a single seat against preferences. Only axes the user actually
 * expressed an opinion on contribute to the score, so the 0-100 result is
 * comparable across preference sets that touch different criteria.
 */
export function scoreSeat(
  seat: Seat,
  preferences: UserPreferences,
  context: ScoringContext
): { score: number; reasons: string[] } {
  const weights: ScoringWeights = { ...DEFAULT_WEIGHTS, ...preferences.weights };
  const axes: AxisResult[] = [];

  if (preferences.seatType && preferences.seatType !== "no-preference" && weights.seatType > 0) {
    const match = seat.columnType === preferences.seatType;
    axes.push({
      value: match ? 1 : 0,
      weight: weights.seatType,
      reason: match
        ? `${seat.column} is a ${seat.columnType} seat as requested`
        : `${seat.column} is a ${seat.columnType} seat, not the requested ${preferences.seatType}`,
    });
  }

  if (preferences.cabinPosition && preferences.cabinPosition !== "no-preference" && weights.cabinPosition > 0) {
    const third = cabinThird(seat.row, context.rows);
    const match = third === preferences.cabinPosition;
    axes.push({
      value: match ? 1 : 0,
      weight: weights.cabinPosition,
      reason: match
        ? `Row ${seat.row} is in the ${third} of the cabin as requested`
        : `Row ${seat.row} is in the ${third} of the cabin, not the requested ${preferences.cabinPosition}`,
    });
  }

  if (preferences.extraLegroom && weights.extraLegroom > 0) {
    axes.push({
      value: seat.extraLegroom ? 1 : 0,
      weight: weights.extraLegroom,
      reason: seat.extraLegroom ? "Extra legroom seat" : "No extra legroom",
    });
  }

  if ((preferences.nearExit || preferences.avoidExitRow) && weights.exit > 0) {
    const wantsExit = !!preferences.nearExit;
    const value = wantsExit ? (seat.isExitRow ? 1 : 0) : seat.isExitRow ? 0 : 1;
    axes.push({
      value,
      weight: weights.exit,
      reason: wantsExit
        ? seat.isExitRow
          ? "Located in an exit row"
          : "Not in an exit row, but exit row was requested"
        : seat.isExitRow
          ? "Located in an exit row, which was to be avoided"
          : "Not in an exit row",
    });
  }

  if (weights.price > 0) {
    const { minPrice, maxPrice } = context.prices;
    const span = maxPrice - minPrice;
    const value = span > 0 ? 1 - (seat.price - minPrice) / span : 1;
    // Price is always a tiebreaker (cheaper is better, all else equal), but
    // only carries its full configured weight when the user actually cares
    // about budget (set maxPrice) - otherwise it shouldn't drown out an
    // explicit preference like "must be an exit row".
    const weight = preferences.maxPrice !== undefined ? weights.price : weights.price * 0.2;
    axes.push({
      value,
      weight,
      reason: `Priced at ${seat.price.toFixed(2)} (range ${minPrice.toFixed(2)}-${maxPrice.toFixed(2)})`,
    });
  }

  if ((preferences.avoidRestroom || preferences.avoidGalley) && weights.restroomGalley > 0) {
    const flags: number[] = [];
    if (preferences.avoidRestroom) flags.push(seat.nearRestroom ? 0 : 1);
    if (preferences.avoidGalley) flags.push(seat.nearGalley ? 0 : 1);
    const value = flags.reduce((a, b) => a + b, 0) / flags.length;
    const issues: string[] = [];
    if (preferences.avoidRestroom && seat.nearRestroom) issues.push("near a restroom");
    if (preferences.avoidGalley && seat.nearGalley) issues.push("near a galley");
    axes.push({
      value,
      weight: weights.restroomGalley,
      reason: issues.length > 0 ? `Seat is ${issues.join(" and ")}` : "Away from restrooms/galleys",
    });
  }

  if (preferences.avoidMiddleSeat && weights.avoidMiddle > 0) {
    const isMiddle = seat.columnType === "middle";
    axes.push({
      value: isMiddle ? 0 : 1,
      weight: weights.avoidMiddle,
      reason: isMiddle ? "Middle seat, which was to be avoided" : "Not a middle seat",
    });
  }

  if (axes.length === 0) {
    return { score: 100, reasons: ["No specific preferences to score against"] };
  }

  const totalWeight = axes.reduce((sum, a) => sum + a.weight, 0);
  const weightedSum = axes.reduce((sum, a) => sum + a.value * a.weight, 0);
  const score = totalWeight > 0 ? (weightedSum / totalWeight) * 100 : 100;
  const reasons = axes.filter((a) => a.reason).map((a) => a.reason as string);

  return { score: Math.round(score * 100) / 100, reasons };
}
