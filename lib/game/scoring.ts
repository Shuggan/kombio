import type { Card, HandSlots, PlayerId, PlayerState } from "./types";

export function handScore(slots: HandSlots): number {
  return slots.reduce((sum, c) => sum + (c?.value ?? 0), 0);
}

export function cardCount(slots: HandSlots): number {
  return slots.filter(Boolean).length;
}

export function occupiedSlots(slots: HandSlots): number[] {
  const out: number[] = [];
  slots.forEach((c, i) => {
    if (c) out.push(i);
  });
  return out;
}

/** Special bonuses: both 14s alone = -15; one 14 + total 25 = -10 */
export function applySpecialBonuses(slots: HandSlots): number {
  const cards = slots.filter((c): c is Card => c !== null);
  if (cards.length === 0) return 0;

  const fourteens = cards.filter((c) => c.value === 14);
  const raw = cards.reduce((s, c) => s + c.value, 0);

  if (cards.length === 2 && fourteens.length === 2) return -15;
  if (fourteens.length === 1 && raw === 25) return -10;
  return raw;
}

export function computeRoundScores(
  players: Record<PlayerId, PlayerState>,
  caller: PlayerId | null,
): Record<PlayerId, number> {
  const raw: Record<PlayerId, number> = {};
  for (const id of Object.keys(players)) {
    raw[id] = applySpecialBonuses(players[id]!.slots);
  }

  if (!caller) return raw;

  const callerScore = raw[caller]!;
  const othersBeat = Object.keys(raw).some(
    (id) => id !== caller && raw[id]! <= callerScore,
  );

  const final: Record<PlayerId, number> = {};
  for (const id of Object.keys(raw)) {
    if (id === caller) {
      final[id] = othersBeat ? callerScore + 15 : callerScore;
    } else {
      final[id] = othersBeat ? raw[id]! : raw[id]! + 10;
    }
  }
  return final;
}

export function lowestScorer(scores: Record<PlayerId, number>): PlayerId {
  let best = Object.keys(scores)[0]!;
  let bestScore = scores[best]!;
  for (const id of Object.keys(scores)) {
    if (scores[id]! < bestScore) {
      bestScore = scores[id]!;
      best = id;
    }
  }
  return best;
}
