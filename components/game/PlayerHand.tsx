"use client";

import { PlayingCard } from "./PlayingCard";
import type { PublicCard, PublicPlayerView } from "@/lib/rooms/types";
import type { SlotIndex } from "@/lib/game/types";
import { cn } from "@/lib/utils";

interface PlayerHandProps {
  player: PublicPlayerView;
  size?: "sm" | "md";
  compact?: boolean;
  active?: boolean;
  highlightSlot?: (slot: SlotIndex) => boolean;
  selectedSlots?: Set<string>;
  onSlotClick?: (slot: SlotIndex) => void;
}

export function PlayerHand({
  player,
  size = "md",
  compact = false,
  active = false,
  highlightSlot,
  selectedSlots,
  onSlotClick,
}: PlayerHandProps) {
  const slots: SlotIndex[] = [0, 1, 2, 3];

  return (
    <div className={cn("flex flex-col items-center", compact ? "gap-1" : "gap-1.5")}>
      <div className="flex items-center gap-1.5">
        <div
          className={cn(
            "size-1.5 rounded-full transition-colors",
            active ? "bg-white shadow-[0_0_8px_white]" : "bg-white/20",
            player.calledCambio && "bg-orange-400 shadow-[0_0_8px_#fb923c]",
          )}
        />
        <span
          className={cn(
            "text-[11px] font-medium tracking-wide text-white/40",
            active && "text-white/80",
            player.calledCambio && "text-orange-400",
            player.isYou && "text-white/70",
          )}
        >
          {player.isYou ? "You" : player.name}
        </span>
      </div>

      <div className={cn("grid grid-cols-2", compact ? "gap-1" : "gap-1.5")}>
        {slots.map((slot) => {
          const card = player.slots[slot] as PublicCard | null;
          const key = `${player.id}:${slot}`;
          const selected = selectedSlots?.has(key);

          return (
            <div key={key} className="relative">
              {card ? (
                <PlayingCard
                  card={
                    card.faceUp && card.value !== null
                      ? { id: card.id, value: card.value as never }
                      : { id: card.id, value: 0 }
                  }
                  faceUp={card.faceUp && card.value !== null}
                  flipping={card.faceUp}
                  size={size}
                  selected={selected}
                  highlight={highlightSlot?.(slot)}
                  onClick={onSlotClick ? () => onSlotClick(slot) : undefined}
                />
              ) : (
                <div
                  className={cn(
                    "border border-dashed border-white/10",
                    size === "sm"
                      ? "h-[68px] w-[48px] rounded-lg sm:h-[80px] sm:w-[56px]"
                      : "h-[90px] w-[64px] rounded-xl sm:h-[108px] sm:w-[76px]",
                  )}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
