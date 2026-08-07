import type { Card, CardValue } from "./types";

/** Kombio deck: 70 cards, values -1…14 */
const DECK_COUNTS: Record<CardValue, number> = {
  [-1]: 3,
  [0]: 3,
  [1]: 5,
  [2]: 5,
  [3]: 5,
  [4]: 5,
  [5]: 5,
  [6]: 5,
  [7]: 5,
  [8]: 5,
  [9]: 5,
  [10]: 5,
  [11]: 5,
  [12]: 5,
  [13]: 2,
  [14]: 2,
};

const ALL_VALUES: CardValue[] = [
  -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
];

export function createDeck(): Card[] {
  const cards: Card[] = [];
  let n = 0;
  for (const value of ALL_VALUES) {
    const count = DECK_COUNTS[value];
    for (let i = 0; i < count; i++) {
      cards.push({ id: `c${n++}`, value });
    }
  }
  return cards;
}

export function shuffle<T>(arr: T[], rng = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = a[i]!;
    a[i] = a[j]!;
    a[j] = tmp;
  }
  return a;
}

export function cardLabel(value: CardValue): string {
  return String(value);
}

export function isAbility(value: CardValue): boolean {
  return value >= 7;
}

export function abilityLabel(value: CardValue): string | null {
  if (value === 7 || value === 8) return "Peek own";
  if (value === 9 || value === 10) return "Peek foe";
  if (value === 11 || value === 12) return "Blind swap";
  if (value === 13) return "Look & swap";
  if (value === 14) return "Double look";
  return null;
}
