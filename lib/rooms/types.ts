import type { GameState, PlayerId } from "@/lib/game/types";

export const MAX_PLAYERS = 4;

export interface RoomPlayer {
  id: PlayerId;
  name: string;
  token: string;
  ready: boolean;
  joinedAt: number;
}

export type RoomStatus = "lobby" | "playing" | "finished";

export interface Room {
  id: string;
  createdAt: number;
  updatedAt: number;
  version: number;
  status: RoomStatus;
  hostId: PlayerId;
  players: RoomPlayer[];
  game: GameState | null;
}

/** Client-facing card (may hide value) */
export interface PublicCard {
  id: string;
  value: number | null;
  faceUp: boolean;
}

export interface PublicPlayerView {
  id: PlayerId;
  name: string;
  ready: boolean;
  isYou: boolean;
  isHost: boolean;
  slots: Array<PublicCard | null>;
  peekedDone: boolean;
  calledCambio: boolean;
  cardCount: number;
}

export interface RoomView {
  id: string;
  status: RoomStatus;
  hostId: PlayerId;
  youId: PlayerId;
  players: PublicPlayerView[];
  seatsOpen: number;
  allReady: boolean;
  version: number;
  game: {
    phase: GameState["phase"];
    turnOrder: PlayerId[];
    currentPlayerId: PlayerId;
    isYourTurn: boolean;
    discardTop: PublicCard | null;
    discardCount: number;
    drawCount: number;
    drawn: PublicCard | null;
    drawnFrom: "draw" | "discard" | null;
    matchLocked: boolean;
    cambioCaller: PlayerId | null;
    finalTurnsLeft: number;
    message: string;
    power: GameState["power"];
    peekCard: PublicCard | null;
    peekKey: string | null;
    pendingMismatch: GameState["pendingMismatch"];
    scores: GameState["scores"];
    winner: PlayerId | null;
    firstTurn: boolean;
  } | null;
}
