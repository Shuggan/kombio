import { nanoid } from "nanoid";
import {
  attemptMatch,
  callCambio,
  confirmDoubleSwap,
  confirmPowerPeek,
  discardDrawn,
  drawCard,
  finishPeek,
  resolveMismatch,
  selectPowerTarget,
  skipAbility,
  slotKey,
  startRound,
  swapDrawnInto,
} from "@/lib/game/engine";
import type { SlotIndex } from "@/lib/game/types";
import { createRoomBlob, loadRoom, saveRoom, ConflictError } from "./store";
import type { Room, RoomPlayer } from "./types";
import { MAX_PLAYERS } from "./types";
import { buildRoomView } from "./view";

export { ConflictError };

function newPlayer(name: string): RoomPlayer {
  return {
    id: nanoid(10),
    name: name.trim().slice(0, 16) || "Player",
    token: nanoid(24),
    ready: false,
    joinedAt: Date.now(),
  };
}

export async function createRoom(name: string): Promise<{ room: Room; token: string }> {
  const host = newPlayer(name);
  host.ready = true; // host is ready by default
  const room: Room = {
    id: nanoid(8),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    version: 1,
    status: "lobby",
    hostId: host.id,
    players: [host],
    game: null,
  };
  await createRoomBlob(room);
  return { room, token: host.token };
}

export async function joinRoom(
  roomId: string,
  name: string,
): Promise<{ room: Room; token: string }> {
  const loaded = await loadRoom(roomId);
  if (!loaded) throw new Error("Room not found");
  const { room, etag } = loaded;

  if (room.status !== "lobby") throw new Error("Game already started");
  if (room.players.length >= MAX_PLAYERS) throw new Error("Room is full");

  const player = newPlayer(name);
  const next: Room = {
    ...room,
    players: [...room.players, player],
  };

  // Auto-start when 4 players all ready — joining player isn't ready yet
  const saved = await saveRoom(next, etag);
  return { room: saved.room, token: player.token };
}

export async function setReady(
  roomId: string,
  token: string,
  ready: boolean,
): Promise<Room> {
  const loaded = await loadRoom(roomId);
  if (!loaded) throw new Error("Room not found");
  let { room, etag } = loaded;

  if (room.status !== "lobby") throw new Error("Game already started");

  const idx = room.players.findIndex((p) => p.token === token);
  if (idx < 0) throw new Error("Not in room");

  const players = room.players.map((p, i) =>
    i === idx ? { ...p, ready } : p,
  );
  room = { ...room, players };

  if (
    players.length === MAX_PLAYERS &&
    players.every((p) => p.ready)
  ) {
    room = beginGame(room);
  }

  const saved = await saveRoom(room, etag);
  return saved.room;
}

function beginGame(room: Room): Room {
  const seats = room.players.map((p) => ({ id: p.id, name: p.name }));
  // Host sits first; turn starts with player left of host = index 1 if we treat host as dealer
  // Kombio: first turn is player left of dealer. Put host as dealer (index 0), start at index 1.
  const game = startRound(seats);
  if (seats.length > 1) {
    game.currentTurn = 1 % seats.length;
  }
  return {
    ...room,
    status: "playing",
    game,
  };
}

export type GameAction =
  | { type: "peek_done" }
  | { type: "draw"; from: "draw" | "discard" }
  | { type: "discard"; useAbility: boolean }
  | { type: "swap"; slot: SlotIndex }
  | { type: "skip_ability" }
  | { type: "power_select"; playerId: string; slot: SlotIndex }
  | { type: "confirm_peek" }
  | { type: "confirm_swap"; doSwap: boolean }
  | { type: "call_cambio" }
  | { type: "match"; playerId: string; slot: SlotIndex }
  | { type: "resolve_mismatch"; choice: "give_card" | "penalty" }
  | { type: "play_again" };

export async function applyAction(
  roomId: string,
  token: string,
  action: GameAction,
): Promise<Room> {
  const loaded = await loadRoom(roomId);
  if (!loaded) throw new Error("Room not found");
  let { room, etag } = loaded;

  const actor = room.players.find((p) => p.token === token);
  if (!actor) throw new Error("Not in room");

  if (action.type === "play_again") {
    if (room.status !== "finished" && room.game?.phase !== "reveal") {
      throw new Error("Round not over");
    }
    // Back to lobby, reset ready except host
    room = {
      ...room,
      status: "lobby",
      game: null,
      players: room.players.map((p) => ({
        ...p,
        ready: p.id === room.hostId,
      })),
    };
    const saved = await saveRoom(room, etag);
    return saved.room;
  }

  if (!room.game || room.status !== "playing") {
    throw new Error("Game not in progress");
  }

  let game = room.game;

  switch (action.type) {
    case "peek_done":
      game = finishPeek(game, actor.id);
      break;
    case "draw":
      game = drawCard(game, actor.id, action.from);
      break;
    case "discard":
      game = discardDrawn(game, actor.id, action.useAbility);
      break;
    case "swap":
      game = swapDrawnInto(game, actor.id, action.slot);
      break;
    case "skip_ability":
      game = skipAbility(game, actor.id);
      break;
    case "power_select":
      game = selectPowerTarget(
        game,
        actor.id,
        slotKey(action.playerId, action.slot),
      );
      break;
    case "confirm_peek":
      game = confirmPowerPeek(game, actor.id);
      break;
    case "confirm_swap":
      game = confirmDoubleSwap(game, actor.id, action.doSwap);
      break;
    case "call_cambio":
      game = callCambio(game, actor.id);
      break;
    case "match":
      game = attemptMatch(game, actor.id, slotKey(action.playerId, action.slot));
      break;
    case "resolve_mismatch":
      game = resolveMismatch(game, actor.id, action.choice);
      break;
    default:
      throw new Error("Unknown action");
  }

  room = {
    ...room,
    game,
    status: game.phase === "reveal" ? "finished" : "playing",
  };

  const saved = await saveRoom(room, etag);
  return saved.room;
}

export async function getView(roomId: string, token: string) {
  const loaded = await loadRoom(roomId);
  if (!loaded) return null;
  return buildRoomView(loaded.room, token);
}
