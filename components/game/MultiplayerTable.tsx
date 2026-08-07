"use client";

import { type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CardPile, PlayingCard } from "./PlayingCard";
import { PlayerHand } from "./PlayerHand";
import { LobbyPanel } from "./HomeScreen";
import { abilityLabel } from "@/lib/game/deck";
import type { CardValue, SlotIndex } from "@/lib/game/types";
import type { GameAction } from "@/lib/rooms/actions";
import type { PublicPlayerView, RoomView } from "@/lib/rooms/types";
import { cn } from "@/lib/utils";

export function MultiplayerTable({
  room,
  onReady,
  onAction,
  actionError,
  acting,
}: {
  room: RoomView;
  onReady: (ready: boolean) => void;
  onAction: (action: GameAction) => Promise<void>;
  actionError?: string | null;
  acting?: boolean;
}) {
  const you = room.players.find((p) => p.isYou)!;

  if (room.status === "lobby" || !room.game) {
    return (
      <div className="relative flex h-dvh w-full items-center justify-center bg-black text-white">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,#141414_0%,#050505_70%)]" />
        <div className="relative z-10">
          <LobbyPanel
            roomId={room.id}
            isHost={you.isHost}
            players={room.players}
            youReady={you.ready}
            allReady={room.allReady}
            seatsOpen={room.seatsOpen}
            onReady={onReady}
          />
        </div>
      </div>
    );
  }

  const game = room.game;

  const others = room.players.filter((p) => !p.isYou);
  const top = others[0];
  const left = others[1];
  const right = others[2];

  const selected = new Set(game.power?.selected ?? []);
  const discardValue = game.discardTop?.value;

  function canMatchHighlight(player: PublicPlayerView, slot: SlotIndex): boolean {
    if (game.matchLocked || discardValue === null || discardValue === undefined) return false;
    if (player.calledCambio) return false;
    if (game.phase === "peek" || game.phase === "reveal") return false;
    const card = player.slots[slot];
    // Only highlight your known face-up peeks matching — otherwise player must remember
    return Boolean(
      player.isYou &&
        card?.faceUp &&
        card.value === discardValue,
    );
  }

  async function onSlot(playerId: string, slot: SlotIndex) {
    if (game.phase === "power_target" && game.isYourTurn) {
      await onAction({ type: "power_select", playerId, slot });
      return;
    }
    if (
      game.phase === "turn_action" &&
      game.isYourTurn &&
      game.drawn &&
      playerId === room.youId
    ) {
      await onAction({ type: "swap", slot });
      return;
    }
    // Match anytime
    if (
      game.phase !== "peek" &&
      game.phase !== "reveal" &&
      game.phase !== "mismatch_resolve"
    ) {
      await onAction({ type: "match", playerId, slot });
    }
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-black text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,#141414_0%,#050505_70%)]" />

      <div className="relative z-10 flex h-full w-full items-center justify-center">
        <div className="flex w-fit max-w-full flex-col items-center gap-3 sm:gap-5">
          {top && (
            <PlayerHand
              player={top}
              size="sm"
              compact
              active={game.currentPlayerId === top.id}
              selectedSlots={selected}
              highlightSlot={(s) => canMatchHighlight(top, s)}
              onSlotClick={(slot) => void onSlot(top.id, slot)}
            />
          )}

          <div className="flex items-center gap-3 sm:gap-5">
            {left && (
              <PlayerHand
                player={left}
                size="sm"
                compact
                active={game.currentPlayerId === left.id}
                selectedSlots={selected}
                onSlotClick={(slot) => void onSlot(left.id, slot)}
              />
            )}

            <div className="flex flex-col items-center gap-3">
              <div className="flex items-end gap-4 sm:gap-6">
                <CardPile
                  count={game.drawCount}
                  onClick={
                    game.isYourTurn && game.phase === "turn_draw"
                      ? () => void onAction({ type: "draw", from: "draw" })
                      : undefined
                  }
                  hint={
                    game.isYourTurn && game.phase === "turn_draw" ? "Draw" : undefined
                  }
                />
                <CardPile
                  count={game.discardCount}
                  faceUp
                  top={
                    game.discardTop?.value !== null && game.discardTop
                      ? {
                          id: game.discardTop.id,
                          value: game.discardTop.value as CardValue,
                        }
                      : null
                  }
                  onClick={
                    game.isYourTurn &&
                    game.phase === "turn_draw" &&
                    game.discardTop &&
                    !game.matchLocked &&
                    !game.firstTurn
                      ? () => void onAction({ type: "draw", from: "discard" })
                      : undefined
                  }
                  hint={
                    game.isYourTurn &&
                    game.phase === "turn_draw" &&
                    game.discardTop &&
                    !game.matchLocked &&
                    !game.firstTurn
                      ? "Take"
                      : undefined
                  }
                />
              </div>

              <AnimatePresence mode="wait">
                {game.drawn?.faceUp && game.drawn.value !== null && (
                  <motion.div
                    key={game.drawn.id}
                    initial={{ opacity: 0, scale: 0.85, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                  >
                    <PlayingCard
                      card={{
                        id: game.drawn.id,
                        value: game.drawn.value as CardValue,
                      }}
                      faceUp
                      flipping
                      size="lg"
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {right && (
              <PlayerHand
                player={right}
                size="sm"
                compact
                active={game.currentPlayerId === right.id}
                selectedSlots={selected}
                onSlotClick={(slot) => void onSlot(right.id, slot)}
              />
            )}
          </div>

          <div className="flex flex-col items-center gap-3 sm:gap-4">
            <PlayerHand
              player={you}
              size="md"
              active={game.currentPlayerId === you.id}
              selectedSlots={selected}
              highlightSlot={(s) => canMatchHighlight(you, s)}
              onSlotClick={(slot) => void onSlot(you.id, slot)}
            />
            <ActionDock
              room={room}
              onAction={onAction}
              actionError={actionError}
              acting={acting}
            />
          </div>
        </div>
      </div>

      <Dialog open={game.phase === "reveal"} onOpenChange={() => {}}>
        <DialogContent
          className="border-white/10 bg-neutral-950 text-white sm:max-w-sm"
          showCloseButton={false}
        >
          <DialogHeader>
            <DialogTitle className="font-[family-name:var(--font-display)] text-xl">
              {game.winner === room.youId
                ? "You win"
                : `${room.players.find((p) => p.id === game.winner)?.name ?? "Someone"} wins`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5 py-1">
            {room.players.map((p) => (
              <div
                key={p.id}
                className={cn(
                  "flex items-center justify-between rounded-lg px-3 py-2 text-sm",
                  p.id === game.winner ? "bg-white/10" : "bg-white/[0.03]",
                )}
              >
                <span className="text-white/70">{p.name}</span>
                <span className="font-[family-name:var(--font-display)] text-lg font-bold">
                  {game.scores[p.id] ?? "—"}
                </span>
              </div>
            ))}
          </div>
          <Button
            className="w-full rounded-full bg-white text-black hover:bg-neutral-200"
            onClick={() => void onAction({ type: "play_again" })}
          >
            Back to lobby
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ActionDock({
  room,
  onAction,
  actionError,
  acting,
}: {
  room: RoomView;
  onAction: (action: GameAction) => Promise<void>;
  actionError?: string | null;
  acting?: boolean;
}) {
  const game = room.game!;
  const you = room.youId;
  const youPlayer = room.players.find((p) => p.isYou);

  return (
    <div className="flex min-h-[52px] w-full max-w-lg flex-col items-center justify-center gap-2 px-2">
      {actionError && (
        <p className="text-center text-xs text-red-400">{actionError}</p>
      )}
      <AnimatePresence mode="wait">
        <motion.div
          key={
            game.phase === "peek"
              ? `peek-${youPlayer?.peekedDone ? "done" : "open"}`
              : `${game.phase}-${game.isYourTurn}-${game.drawn?.id ?? ""}-${game.power?.kind ?? ""}-${game.pendingMismatch ? "mm" : ""}`
          }
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className="flex flex-col items-center gap-2"
        >
          {game.phase === "peek" && !youPlayer?.peekedDone && (
            <>
              <Prompt>Look at your bottom two cards, then ready up</Prompt>
              <Primary
                disabled={acting}
                onClick={() => void onAction({ type: "peek_done" })}
              >
                {acting ? "…" : "Ready"}
              </Primary>
            </>
          )}

          {game.phase === "peek" && youPlayer?.peekedDone && (
            <div className="flex flex-col items-center gap-2">
              <Prompt>Ready — waiting for everyone to peek</Prompt>
              <ul className="w-full min-w-[200px] space-y-1">
                {room.players.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between text-xs text-white/50"
                  >
                    <span>{p.isYou ? "You" : p.name}</span>
                    <span className={p.peekedDone ? "text-emerald-400" : "text-white/30"}>
                      {p.peekedDone ? "Ready" : "Peeking…"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {game.phase === "mismatch_resolve" &&
            game.pendingMismatch?.targetPlayerId === you && (
              <>
                <Prompt>
                  Wrong match on you ({game.pendingMismatch.revealedCard.value}). Choose:
                </Prompt>
                <div className="flex gap-2">
                  <Secondary
                    onClick={() =>
                      void onAction({ type: "resolve_mismatch", choice: "give_card" })
                    }
                  >
                    Give them the card
                  </Secondary>
                  <Primary
                    onClick={() =>
                      void onAction({ type: "resolve_mismatch", choice: "penalty" })
                    }
                  >
                    Penalty instead
                  </Primary>
                </div>
              </>
            )}

          {game.phase === "mismatch_resolve" &&
            game.pendingMismatch?.targetPlayerId !== you && (
              <Prompt muted>Resolving mismatch…</Prompt>
            )}

          {game.phase === "turn_action" && game.isYourTurn && game.drawn && (
            <>
              <Prompt>
                {game.drawnFrom === "discard"
                  ? "Tap one of your cards to swap in"
                  : "Tap a card to swap, or discard"}
              </Prompt>
              {game.drawn.faceUp && game.drawnFrom === "draw" && (
                <div className="flex flex-wrap justify-center gap-2">
                  <Secondary
                    onClick={() => void onAction({ type: "discard", useAbility: false })}
                  >
                    Discard
                  </Secondary>
                  {game.drawn.value !== null &&
                    abilityLabel(game.drawn.value as CardValue) && (
                      <Primary
                        onClick={() =>
                          void onAction({ type: "discard", useAbility: true })
                        }
                      >
                        Use {abilityLabel(game.drawn.value as CardValue)}
                      </Primary>
                    )}
                </div>
              )}
            </>
          )}

          {game.phase === "power_target" && game.isYourTurn && (
            <>
              <Prompt>{game.message}</Prompt>
              <div className="flex gap-2">
                <Ghost onClick={() => void onAction({ type: "skip_ability" })}>
                  Skip
                </Ghost>
              </div>
            </>
          )}

          {game.phase === "power_confirm" && game.isYourTurn && game.power && (
            <>
              {(game.power.kind === "peek_own" || game.power.kind === "peek_opp") && (
                <Primary onClick={() => void onAction({ type: "confirm_peek" })}>
                  Done
                </Primary>
              )}
              {game.power.kind === "double_look_swap" && (
                <div className="flex gap-2">
                  <Secondary
                    onClick={() =>
                      void onAction({ type: "confirm_swap", doSwap: false })
                    }
                  >
                    Keep
                  </Secondary>
                  <Primary
                    onClick={() =>
                      void onAction({ type: "confirm_swap", doSwap: true })
                    }
                  >
                    Swap
                  </Primary>
                </div>
              )}
            </>
          )}

          {game.phase === "turn_draw" && game.isYourTurn && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Prompt muted>Draw from a pile</Prompt>
              <Ghost
                className="border border-orange-400/40 text-orange-300 hover:bg-orange-400/10"
                onClick={() => void onAction({ type: "call_cambio" })}
                disabled={Boolean(game.cambioCaller)}
              >
                Call Cambio
              </Ghost>
            </div>
          )}

          {game.phase === "turn_draw" && !game.isYourTurn && (
            <Prompt muted>{game.message}</Prompt>
          )}

          {game.phase === "turn_action" && !game.isYourTurn && (
            <Prompt muted>{game.message}</Prompt>
          )}

          {game.phase === "power_target" && !game.isYourTurn && (
            <Prompt muted>Ability in play…</Prompt>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Prompt({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <p className={cn("text-center text-sm font-medium", muted ? "text-white/35" : "text-white/70")}>
      {children}
    </p>
  );
}

function Primary({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      disabled={disabled}
      className="h-10 rounded-full bg-white px-6 font-semibold text-black hover:bg-neutral-200 disabled:opacity-50"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function Secondary({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <Button
      className="h-10 rounded-full bg-white/10 px-5 font-medium text-white hover:bg-white/15"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function Ghost({
  children,
  onClick,
  disabled,
  className,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Button
      variant="ghost"
      disabled={disabled}
      className={cn(
        "h-10 rounded-full px-4 text-white/50 hover:bg-white/5 hover:text-white/80",
        className,
      )}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
