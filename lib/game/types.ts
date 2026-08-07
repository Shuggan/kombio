/** Kombio-style numbered cards: values from -1 to 14 (no suits). */
export type CardValue =
  | -1
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14;

export type CardId = string;
export type PlayerId = string;
export type SlotIndex = 0 | 1 | 2 | 3;
export type SlotKey = `${PlayerId}:${SlotIndex}`;

export interface Card {
  id: CardId;
  value: CardValue;
}

/** 2×2 grid: [TL, TR, BL, BR] — bottom row (2,3) are the peek cards */
export type HandSlots = Array<Card | null>;

export type Phase =
  | "peek"
  | "turn_draw"
  | "turn_action"
  | "power_target"
  | "power_confirm"
  | "mismatch_resolve"
  | "reveal";

export type PowerKind =
  | "peek_own"
  | "peek_opp"
  | "blind_swap"
  | "look_swap"
  | "double_look_swap";

export interface PowerState {
  kind: PowerKind;
  card: Card;
  selected: string[];
  peeked: Record<string, Card>;
  canSwap: boolean;
}

export interface DrawnState {
  card: Card;
  from: "draw" | "discard";
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  slots: HandSlots;
  /** Own slots this player currently knows (server-side) */
  knownOwn: Partial<Record<SlotIndex, true>>;
  peekedDone: boolean;
  calledCambio: boolean;
  /** Match attempts used this turn (max 1) */
  matchAttemptsThisTurn: number;
}

export interface PendingMismatch {
  matcherId: PlayerId;
  targetPlayerId: PlayerId;
  targetSlot: SlotIndex;
  revealedCard: Card;
}

export interface GameState {
  phase: Phase;
  players: Record<PlayerId, PlayerState>;
  turnOrder: PlayerId[];
  currentTurn: number;
  drawPile: Card[];
  discardPile: Card[];
  drawn: DrawnState | null;
  power: PowerState | null;
  matchLocked: boolean;
  cambioCaller: PlayerId | null;
  finalTurnsLeft: number;
  winner: PlayerId | null;
  scores: Partial<Record<PlayerId, number>>;
  pendingMismatch: PendingMismatch | null;
  /** Transient server peek shown only to actor */
  peekFor: { playerId: PlayerId; key: string; card: Card } | null;
  message: string;
  firstTurn: boolean;
}
