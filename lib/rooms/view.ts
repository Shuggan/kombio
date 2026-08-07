import { currentPlayerId } from "@/lib/game/engine";
import { cardCount } from "@/lib/game/scoring";
import type { Card, GameState, PlayerId, SlotIndex } from "@/lib/game/types";
import type { PublicCard, PublicPlayerView, Room, RoomView } from "./types";
import { MAX_PLAYERS } from "./types";

function toPublicCard(card: Card, faceUp: boolean): PublicCard {
  return {
    id: card.id,
    value: faceUp ? card.value : null,
    faceUp,
  };
}

export function buildRoomView(room: Room, viewerToken: string): RoomView | null {
  const you = room.players.find((p) => p.token === viewerToken);
  if (!you) return null;

  const game = room.game;
  const players: PublicPlayerView[] = room.players.map((p) => {
    const isYou = p.id === you.id;
    const gp = game?.players[p.id];
    const slots: PublicPlayerView["slots"] = [0, 1, 2, 3].map((slot) => {
      const card = gp?.slots[slot as SlotIndex] ?? null;
      if (!card) return null;

      let faceUp = false;
      if (room.status === "finished" || game?.phase === "reveal") {
        faceUp = true;
      } else if (
        game?.peekFor?.playerId === you.id &&
        game.peekFor.key === `${p.id}:${slot}`
      ) {
        faceUp = true;
      }

      // During peek phase, before confirming, show bottom two to that player only
      if (
        isYou &&
        game?.phase === "peek" &&
        !gp?.peekedDone &&
        (slot === 2 || slot === 3)
      ) {
        faceUp = true;
      }

      return toPublicCard(card, faceUp);
    });

    return {
      id: p.id,
      name: p.name,
      ready: p.ready,
      isYou,
      isHost: p.id === room.hostId,
      slots,
      peekedDone: gp?.peekedDone ?? false,
      calledCambio: gp?.calledCambio ?? false,
      cardCount: gp ? cardCount(gp.slots) : 0,
    };
  });

  let gameView: RoomView["game"] = null;
  if (game) {
    gameView = sanitizeGame(game, you.id);
  }

  return {
    id: room.id,
    status: room.status,
    hostId: room.hostId,
    youId: you.id,
    players,
    seatsOpen: MAX_PLAYERS - room.players.length,
    allReady:
      room.players.length === MAX_PLAYERS && room.players.every((p) => p.ready),
    version: room.version,
    game: gameView,
  };
}

function sanitizeGame(game: GameState, youId: PlayerId): NonNullable<RoomView["game"]> {
  const turnId = currentPlayerId(game);
  const top = game.discardPile[game.discardPile.length - 1] ?? null;

  const drawn =
    game.drawn && turnId === youId
      ? toPublicCard(game.drawn.card, true)
      : game.drawn
        ? { id: game.drawn.card.id, value: null, faceUp: false }
        : null;

  const peekCard =
    game.peekFor?.playerId === youId
      ? toPublicCard(game.peekFor.card, true)
      : null;

  return {
    phase: game.phase,
    turnOrder: game.turnOrder,
    currentPlayerId: turnId,
    isYourTurn: turnId === youId,
    discardTop: top ? toPublicCard(top, true) : null,
    discardCount: game.discardPile.length,
    drawCount: game.drawPile.length,
    drawn,
    drawnFrom: game.drawn?.from ?? null,
    matchLocked: game.matchLocked,
    cambioCaller: game.cambioCaller,
    finalTurnsLeft: game.finalTurnsLeft,
    message: game.message,
    power: turnId === youId ? game.power : game.power
      ? { ...game.power, peeked: {} }
      : null,
    peekCard,
    peekKey: game.peekFor?.playerId === youId ? game.peekFor.key : null,
    pendingMismatch: game.pendingMismatch,
    scores: game.phase === "reveal" ? game.scores : {},
    winner: game.winner,
    firstTurn: game.firstTurn,
  };
}
