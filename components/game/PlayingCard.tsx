"use client";

import { motion } from "framer-motion";
import { abilityLabel } from "@/lib/game/deck";
import type { Card, CardValue } from "@/lib/game/types";
import { cn } from "@/lib/utils";

function accentFor(value: CardValue): string {
  if (value < 0) return "#34d399";
  if (value <= 3) return "#a3a3a3";
  if (value <= 6) return "#e5e5e5";
  if (value === 13 || value === 14) return "#f97316";
  return "#fafafa";
}

interface PlayingCardProps {
  card?: Card | null;
  faceUp?: boolean;
  selected?: boolean;
  highlight?: boolean;
  dimmed?: boolean;
  flipping?: boolean;
  size?: "sm" | "md" | "lg";
  onClick?: () => void;
  className?: string;
  label?: string;
}

const SIZE = {
  sm: { box: "w-[48px] h-[68px] sm:w-[56px] sm:h-[80px]", radius: "rounded-lg", num: "text-xl sm:text-2xl", corner: "text-[10px] sm:text-xs" },
  md: { box: "w-[64px] h-[90px] sm:w-[76px] sm:h-[108px]", radius: "rounded-xl", num: "text-3xl sm:text-4xl", corner: "text-sm" },
  lg: { box: "w-[80px] h-[114px] sm:w-[96px] sm:h-[136px]", radius: "rounded-xl", num: "text-4xl sm:text-5xl", corner: "text-base" },
};

export function PlayingCard({
  card,
  faceUp = false,
  selected = false,
  highlight = false,
  dimmed = false,
  flipping = false,
  size = "md",
  onClick,
  className,
  label,
}: PlayingCardProps) {
  const s = SIZE[size];
  const clickable = Boolean(onClick);

  return (
    <motion.button
      type="button"
      disabled={!clickable}
      onClick={onClick}
      whileHover={clickable ? { y: -3, scale: 1.04 } : undefined}
      whileTap={clickable ? { scale: 0.96 } : undefined}
      className={cn(
        "relative shrink-0 border-0 bg-transparent p-0 [perspective:800px]",
        clickable ? "cursor-pointer" : "cursor-default",
        dimmed && "opacity-35",
        className,
      )}
      aria-label={label ?? (card && faceUp ? `Card ${card.value}` : "Face-down card")}
    >
      <motion.div
        className={cn(
          "relative shadow-lg shadow-black/50",
          s.box,
          s.radius,
          selected && "ring-2 ring-white ring-offset-2 ring-offset-black",
          highlight && "ring-2 ring-orange-400 ring-offset-2 ring-offset-black",
        )}
        style={{ transformStyle: "preserve-3d" }}
        animate={{ rotateY: faceUp ? 180 : 0 }}
        initial={false}
        transition={
          flipping
            ? { type: "spring", stiffness: 160, damping: 16 }
            : { duration: 0.4, ease: [0.22, 1, 0.36, 1] }
        }
      >
        {/* Back */}
        <div
          className={cn("absolute inset-0 overflow-hidden bg-neutral-900", s.radius)}
          style={{ backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" }}
        >
          <CardBack />
        </div>

        {/* Face */}
        <div
          className={cn("absolute inset-0 overflow-hidden", s.radius)}
          style={{
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            transform: "rotateY(180deg)",
          }}
        >
          {card ? <CardFace value={card.value} size={size} /> : <CardBack />}
        </div>
      </motion.div>
    </motion.button>
  );
}

function CardFace({ value, size }: { value: CardValue; size: "sm" | "md" | "lg" }) {
  const ability = abilityLabel(value);
  const accent = accentFor(value);
  const s = SIZE[size];
  const dark = value < 0 || value >= 7;

  return (
    <div
      className={cn(
        "relative flex h-full w-full flex-col justify-between p-[12%]",
        dark ? "bg-neutral-950 text-white" : "bg-neutral-100 text-neutral-950",
      )}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.08]"
        style={{
          backgroundImage: `linear-gradient(135deg, transparent 48%, ${accent} 48%, ${accent} 52%, transparent 52%)`,
        }}
      />
      <div className="relative flex items-start justify-between">
        <span className={cn("font-[family-name:var(--font-display)] font-bold leading-none", s.corner)}>
          {value}
        </span>
        <span className="mt-0.5 size-1.5 rounded-full" style={{ background: accent }} />
      </div>
      <div className="relative flex flex-1 items-center justify-center">
        <span
          className={cn("font-[family-name:var(--font-display)] font-black leading-none", s.num)}
          style={{ color: accent }}
        >
          {value}
        </span>
      </div>
      <div className="relative flex min-h-[12px] items-end justify-between">
        {ability ? (
          <span
            className={cn(
              "rounded px-1 py-px font-sans uppercase tracking-wider opacity-70",
              size === "sm" ? "text-[5px]" : "text-[7px]",
              dark ? "bg-white/10" : "bg-black/10",
            )}
          >
            {ability}
          </span>
        ) : (
          <span />
        )}
        <span className={cn("font-[family-name:var(--font-display)] font-bold leading-none rotate-180", s.corner)}>
          {value}
        </span>
      </div>
    </div>
  );
}

function CardBack() {
  return (
    <div className="relative flex h-full w-full items-center justify-center bg-neutral-900">
      <div
        className="absolute inset-[7%] rounded-[10px] border border-white/10"
        style={{
          background: `
            repeating-linear-gradient(45deg, #171717 0 5px, #0f0f0f 5px 10px),
            repeating-linear-gradient(-45deg, transparent 0 5px, rgba(255,255,255,0.03) 5px 10px)
          `,
        }}
      />
      <div className="absolute inset-[18%] rounded-full border border-white/10" />
      <span className="relative z-10 font-[family-name:var(--font-display)] text-sm font-black text-white/40 sm:text-base">
        C
      </span>
    </div>
  );
}

export function CardPile({
  count,
  faceUp,
  top,
  onClick,
  disabled,
  hint,
}: {
  count: number;
  faceUp?: boolean;
  top?: Card | null;
  onClick?: () => void;
  disabled?: boolean;
  hint?: string;
}) {
  const active = Boolean(onClick) && !disabled;

  return (
    <div className="relative flex flex-col items-center gap-1.5">
      <div className="relative">
        {count > 1 && (
          <div className="absolute -left-0.5 -top-0.5 h-[90px] w-[64px] rounded-xl bg-neutral-800 sm:h-[108px] sm:w-[76px]" />
        )}
        {count > 0 ? (
          <PlayingCard
            card={top}
            faceUp={faceUp && !!top}
            onClick={disabled ? undefined : onClick}
            size="md"
            className={active ? "brightness-110" : undefined}
          />
        ) : (
          <div className="flex h-[90px] w-[64px] items-center justify-center rounded-xl border border-dashed border-white/15 sm:h-[108px] sm:w-[76px]" />
        )}
        {active && (
          <motion.div
            className="pointer-events-none absolute -inset-1 rounded-[16px] border border-white/40"
            animate={{ opacity: [0.35, 0.9, 0.35] }}
            transition={{ duration: 1.6, repeat: Infinity }}
          />
        )}
      </div>
      {hint && active && (
        <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/50">
          {hint}
        </span>
      )}
    </div>
  );
}
