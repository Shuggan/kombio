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
import { ConflictError, createRoomBlob, mutateRoom } from "./store";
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
  host.ready = true;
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
  const saved = await createRoomBlob(room);
  return { room: saved.room, token: host.token };
}

export async function joinRoom(
  roomId: string,
  name: string,
): Promise<{ room: Room; token: string }> {
  const player = newPlayer(name);
  const room = await mutateRoom(roomId, (current) => {
    if (current.status !== "lobby") throw new Error("Game already started");
    if (current.players.length >= MAX_PLAYERS) throw new Error("Room is full");
    if (current.players.some((p) => p.token === player.token)) return current;
    return {
      ...current,
      players: [...current.players, player],
    };
  });
  return { room, token: player.token };
}

export async function setReady(
  roomId: string,
  token: string,
  ready: boolean,
): Promise<Room> {
  return mutateRoom(roomId, (current) => {
    if (current.status !== "lobby") {
      // Already playing — idempotent
      if (current.status === "playing") return current;
      throw new Error("Game already started");
    }

    const idx = current.players.findIndex((p) => p.token === token);
    if (idx < 0) throw new Error("Not in room");

    const players = current.players.map((p, i) =>
      i === idx ? { ...p, ready } : p,
    );

    let next: Room = { ...current, players };

    if (players.length === MAX_PLAYERS && players.every((p) => p.ready)) {
      next = beginGame(next);
    }

    return next;
  });
}

function beginGame(room: Room): Room {
  // Stable order: join order. Host (dealer) is first; first turn is left of dealer.
  const seats = room.players.map((p) => ({ id: p.id, name: p.name }));
  const game = startRound(seats);
  // Player left of dealer = index 1
  game.currentTurn = seats.length > 1 ? 1 : 0;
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
  return mutateRoom(roomId, (current) => {
    const actor = current.players.find((p) => p.token === token);
    if (!actor) throw new Error("Not in room");

    if (action.type === "play_again") {
      if (current.status !== "finished" && current.game?.phase !== "reveal") {
        throw new Error("Round not over");
      }
      return {
        ...current,
        status: "lobby",
        game: null,
        players: current.players.map((p) => ({
          ...p,
          ready: p.id === current.hostId,
        })),
      };
    }

    if (!current.game || current.status !== "playing") {
      throw new Error("Game not in progress");
    }

    let game = current.game;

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
        game = attemptMatch(
          game,
          actor.id,
          slotKey(action.playerId, action.slot),
        );
        break;
      case "resolve_mismatch":
        game = resolveMismatch(game, actor.id, action.choice);
        break;
      default:
        throw new Error("Unknown action");
    }

    return {
      ...current,
      game,
      status: game.phase === "reveal" ? "finished" : "playing",
    };
  });
}

export async function getView(roomId: string, token: string) {
  const { loadRoom } = await import("./store");
  const loaded = await loadRoom(roomId);
  if (!loaded) return null;
  return buildRoomView(loaded.room, token);
}
