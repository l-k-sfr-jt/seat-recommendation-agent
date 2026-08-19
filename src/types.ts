export type SeatColumnType = "window" | "middle" | "aisle";

export type CabinClass = "economy" | "premium-economy" | "business" | "first";

export interface Seat {
  /** Unique seat identifier, e.g. "14A" */
  id: string;
  row: number;
  /** Column letter, e.g. "A" */
  column: string;
  columnType: SeatColumnType;
  cabinClass: CabinClass;
  available: boolean;
  price: number;
  extraLegroom: boolean;
  isExitRow: boolean;
  nearRestroom: boolean;
  nearGalley: boolean;
  wheelchairAccessible: boolean;
  /** true for the last row / seats that don't recline */
  noRecline?: boolean;
}

export interface SeatMap {
  /** e.g. flight or venue identifier */
  id: string;
  seats: Seat[];
}

export type CabinPosition = "front" | "middle" | "back" | "no-preference";

export interface UserPreferences {
  /** Preferred column type; "no-preference" disables scoring on this axis */
  seatType?: SeatColumnType | "no-preference";
  cabinPosition?: CabinPosition;
  cabinClass?: CabinClass;
  extraLegroom?: boolean;
  nearExit?: boolean;
  avoidExitRow?: boolean;
  wheelchairAccessible?: boolean;
  avoidMiddleSeat?: boolean;
  avoidRestroom?: boolean;
  avoidGalley?: boolean;
  maxPrice?: number;
  /** Number of seats needed together, e.g. traveling as a family */
  groupSize?: number;
  /** Per-criterion weight overrides (0 disables, higher = more important) */
  weights?: Partial<ScoringWeights>;
}

export interface ScoringWeights {
  seatType: number;
  cabinPosition: number;
  extraLegroom: number;
  exit: number;
  price: number;
  restroomGalley: number;
  avoidMiddle: number;
}

export interface ScoredSeat {
  seat: Seat;
  score: number;
  reasons: string[];
}

export interface GroupRecommendation {
  seats: Seat[];
  score: number;
  reasons: string[];
}
