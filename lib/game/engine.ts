import { abilityLabel, createDeck, isAbility, shuffle } from "./deck";
import {
  cardCount,
  computeRoundScores,
  lowestScorer,
  occupiedSlots,
} from "./scoring";
import type {
  Card,
  CardValue,
  DrawnState,
  GameState,
  HandSlots,
  PendingMismatch,
  Phase,
  PlayerId,
  PlayerState,
  PowerKind,
  PowerState,
  SlotIndex,
  SlotKey,
} from "./types";

export function slotKey(playerId: PlayerId, slot: SlotIndex | number): SlotKey {
  return `${playerId}:${slot}` as SlotKey;
}

export function parseSlotKey(key: string): { playerId: PlayerId; slot: SlotIndex } {
  const idx = key.lastIndexOf(":");
  const playerId = key.slice(0, idx);
  const slot = Number(key.slice(idx + 1)) as SlotIndex;
  return { playerId, slot };
}

function powerKindFor(value: CardValue): PowerKind | null {
  if (value === 7 || value === 8) return "peek_own";
  if (value === 9 || value === 10) return "peek_opp";
  if (value === 11 || value === 12) return "blind_swap";
  if (value === 13) return "look_swap";
  if (value === 14) return "double_look_swap";
  return null;
}

function makePlayer(id: PlayerId, name: string, slots: HandSlots): PlayerState {
  return {
    id,
    name,
    slots,
    knownOwn: {},
    peekedDone: false,
    calledCambio: false,
    matchAttemptsThisTurn: 0,
  };
}

export function startRound(
  seats: Array<{ id: PlayerId; name: string }>,
): GameState {
  const deck = shuffle(createDeck());
  const rest = [...deck];
  const players: Record<PlayerId, PlayerState> = {};
  const turnOrder: PlayerId[] = [];

  for (const seat of seats) {
    const slots: HandSlots = [
      rest.pop()!,
      rest.pop()!,
      rest.pop()!,
      rest.pop()!,
    ];
    players[seat.id] = makePlayer(seat.id, seat.name, slots);
    turnOrder.push(seat.id);
  }

  return {
    phase: "peek",
    players,
    turnOrder,
    currentTurn: 0,
    drawPile: rest,
    discardPile: [],
    drawn: null,
    power: null,
    matchLocked: false,
    cambioCaller: null,
    finalTurnsLeft: 0,
    winner: null,
    scores: {},
    pendingMismatch: null,
    peekFor: null,
    message: "Peek your bottom two cards",
    firstTurn: true,
  };
}

export function currentPlayerId(state: GameState): PlayerId {
  return state.turnOrder[state.currentTurn % state.turnOrder.length]!;
}

export function currentPlayer(state: GameState): PlayerState {
  return state.players[currentPlayerId(state)]!;
}

function reshapeDraw(state: GameState): GameState {
  if (state.drawPile.length > 0) return state;
  if (state.discardPile.length <= 1) return state;
  const top = state.discardPile[state.discardPile.length - 1]!;
  const rest = state.discardPile.slice(0, -1);
  return {
    ...state,
    drawPile: shuffle(rest),
    discardPile: [top],
  };
}

function drawFromPile(state: GameState): { state: GameState; card: Card | null } {
  let s = reshapeDraw(state);
  const card = s.drawPile[s.drawPile.length - 1] ?? null;
  if (!card) return { state: s, card: null };
  return { state: { ...s, drawPile: s.drawPile.slice(0, -1) }, card };
}

function patchPlayer(
  state: GameState,
  playerId: PlayerId,
  patch: Partial<PlayerState>,
): GameState {
  const p = state.players[playerId]!;
  return {
    ...state,
    players: { ...state.players, [playerId]: { ...p, ...patch } },
  };
}

function getCardAt(state: GameState, key: string): Card | null {
  const { playerId, slot } = parseSlotKey(key);
  return state.players[playerId]?.slots[slot] ?? null;
}

function setCardAt(state: GameState, key: string, card: Card | null): GameState {
  const { playerId, slot } = parseSlotKey(key);
  const player = state.players[playerId]!;
  const slots = [...player.slots] as HandSlots;
  slots[slot] = card;
  const knownOwn = { ...player.knownOwn };
  if (!card) delete knownOwn[slot];
  return patchPlayer(state, playerId, { slots, knownOwn });
}

function forgetSlot(state: GameState, key: string): GameState {
  const { playerId, slot } = parseSlotKey(key);
  const knownOwn = { ...state.players[playerId]!.knownOwn };
  delete knownOwn[slot];
  return patchPlayer(state, playerId, { knownOwn });
}

function knowOwn(state: GameState, playerId: PlayerId, slot: SlotIndex): GameState {
  return patchPlayer(state, playerId, {
    knownOwn: { ...state.players[playerId]!.knownOwn, [slot]: true },
  });
}

export function finishPeek(state: GameState, playerId: PlayerId): GameState {
  if (state.phase !== "peek") return state;
  const player = state.players[playerId];
  if (!player || player.peekedDone) return state;

  let next = knowOwn(state, playerId, 2);
  next = knowOwn(next, playerId, 3);
  next = patchPlayer(next, playerId, { peekedDone: true });

  const allDone = next.turnOrder.every((id) => next.players[id]!.peekedDone);
  if (!allDone) {
    return { ...next, message: "Ready — waiting for everyone to peek" };
  }

  return {
    ...next,
    phase: "turn_draw",
    message: `${next.players[currentPlayerId(next)]!.name}'s turn`,
  };
}

export function drawCard(
  state: GameState,
  playerId: PlayerId,
  from: "draw" | "discard",
): GameState {
  if (state.phase !== "turn_draw") return state;
  if (currentPlayerId(state) !== playerId) return state;
  if (state.players[playerId]!.calledCambio) return state;
  if (state.pendingMismatch) return state;

  if (from === "discard") {
    if (state.firstTurn) return { ...state, message: "First turn: draw from the deck" };
    if (state.matchLocked) return { ...state, message: "Discard already matched" };
    if (state.discardPile.length === 0) return { ...state, message: "Discard empty" };
    const card = state.discardPile[state.discardPile.length - 1]!;
    return {
      ...state,
      discardPile: state.discardPile.slice(0, -1),
      drawn: { card, from: "discard" },
      phase: "turn_action",
      message: `${state.players[playerId]!.name} took discard — must swap`,
    };
  }

  const { state: s, card } = drawFromPile(state);
  if (!card) return { ...s, message: "Deck empty" };
  return {
    ...s,
    drawn: { card, from: "draw" },
    phase: "turn_action",
    message: "Swap into your hand or discard",
  };
}

function beginPower(state: GameState, card: Card): GameState {
  const kind = powerKindFor(card.value);
  if (!kind) {
    return advanceTurn({
      ...state,
      drawn: null,
      matchLocked: false,
      message: `Discarded ${card.value}`,
    });
  }

  const power: PowerState = {
    kind,
    card,
    selected: [],
    peeked: {},
    canSwap: kind === "look_swap" || kind === "double_look_swap",
  };

  const hints: Record<PowerKind, string> = {
    peek_own: "Select one of your cards",
    peek_opp: "Select an opponent's card",
    blind_swap: "Select two cards to swap",
    look_swap: "Select a card to look at",
    double_look_swap: "Select two cards to look at",
  };

  return {
    ...state,
    phase: "power_target",
    drawn: null,
    power,
    matchLocked: false,
    message: `${abilityLabel(card.value)} — ${hints[kind]}`,
  };
}

export function discardDrawn(
  state: GameState,
  playerId: PlayerId,
  useAbility: boolean,
): GameState {
  if (state.phase !== "turn_action" || !state.drawn) return state;
  if (currentPlayerId(state) !== playerId) return state;
  if (state.drawn.from === "discard") {
    return { ...state, message: "Discard draws must be swapped in" };
  }

  const card = state.drawn.card;
  const next: GameState = {
    ...state,
    discardPile: [...state.discardPile, card],
    drawn: null,
    matchLocked: false,
    firstTurn: false,
  };

  if (useAbility && isAbility(card.value)) return beginPower(next, card);

  return advanceTurn({ ...next, message: `Discarded ${card.value}` });
}

export function swapDrawnInto(
  state: GameState,
  playerId: PlayerId,
  slot: SlotIndex,
): GameState {
  if (state.phase !== "turn_action" || !state.drawn) return state;
  if (currentPlayerId(state) !== playerId) return state;

  const player = state.players[playerId]!;
  const newSlots = [...player.slots] as HandSlots;
  const outgoing = newSlots[slot];
  newSlots[slot] = state.drawn.card;
  const knownOwn = { ...player.knownOwn, [slot]: true };

  let discardPile = state.discardPile;
  if (outgoing) discardPile = [...discardPile, outgoing];

  const next = patchPlayer(
    {
      ...state,
      discardPile,
      drawn: null,
      matchLocked: false,
      firstTurn: false,
      phase: "turn_draw",
      message: outgoing
        ? `Swapped in ${state.drawn.card.value}`
        : `Placed ${state.drawn.card.value}`,
    },
    playerId,
    { slots: newSlots, knownOwn },
  );

  return advanceTurn(next);
}

export function skipAbility(state: GameState, playerId: PlayerId): GameState {
  if (state.phase !== "power_target" && state.phase !== "power_confirm") {
    return state;
  }
  if (currentPlayerId(state) !== playerId) return state;
  return advanceTurn({
    ...state,
    phase: "turn_draw",
    power: null,
    peekFor: null,
    message: "Ability skipped",
  });
}

export function selectPowerTarget(
  state: GameState,
  playerId: PlayerId,
  key: SlotKey,
): GameState {
  if (state.phase !== "power_target" || !state.power) return state;
  if (currentPlayerId(state) !== playerId) return state;

  const card = getCardAt(state, key);
  if (!card) return { ...state, message: "Empty slot" };

  const { playerId: targetId, slot } = parseSlotKey(key);
  const power = state.power;
  const actor = state.players[playerId]!;

  if (power.kind === "peek_own") {
    if (targetId !== playerId) return { ...state, message: "Pick your own card" };
    let next = knowOwn(state, playerId, slot);
    next = {
      ...next,
      peekFor: { playerId, key, card },
      phase: "power_confirm",
      power: { ...power, selected: [key], peeked: { [key]: card } },
      message: `Your card is ${card.value}`,
    };
    return next;
  }

  if (power.kind === "peek_opp") {
    if (targetId === playerId) return { ...state, message: "Pick an opponent" };
    if (state.players[targetId]!.calledCambio) {
      return { ...state, message: "Caller's hand is locked" };
    }
    return {
      ...state,
      peekFor: { playerId, key, card },
      phase: "power_confirm",
      power: { ...power, selected: [key], peeked: { [key]: card } },
      message: `Saw ${card.value}`,
    };
  }

  if (power.kind === "blind_swap") {
    if (state.players[targetId]!.calledCambio && targetId !== playerId) {
      return { ...state, message: "Caller's hand is locked" };
    }
    const selected = power.selected.includes(key)
      ? power.selected.filter((k) => k !== key)
      : [...power.selected, key].slice(-2);

    if (selected.length < 2) {
      return {
        ...state,
        power: { ...power, selected },
        message: selected.length === 1 ? "Select second card" : "Select two cards",
      };
    }

    const [a, b] = selected as [string, string];
    const cardA = getCardAt(state, a);
    const cardB = getCardAt(state, b);
    if (!cardA || !cardB) return state;
    let next = setCardAt(state, a, cardB);
    next = setCardAt(next, b, cardA);
    next = forgetSlot(next, a);
    next = forgetSlot(next, b);
    return advanceTurn({
      ...next,
      phase: "turn_draw",
      power: null,
      peekFor: null,
      message: "Blind swap done",
    });
  }

  if (power.kind === "look_swap") {
    if (state.players[targetId]!.calledCambio && targetId !== playerId) {
      return { ...state, message: "Caller's hand is locked" };
    }
    if (power.selected.length === 0) {
      let next = state;
      if (targetId === playerId) next = knowOwn(next, playerId, slot);
      return {
        ...next,
        peekFor: { playerId, key, card },
        power: { ...power, selected: [key], peeked: { [key]: card } },
        message: `Saw ${card.value}. Tap another to swap, or skip`,
        phase: "power_target",
      };
    }

    const first = power.selected[0]!;
    if (first === key) return state;
    const cardA = getCardAt(state, first);
    const cardB = getCardAt(state, key);
    if (!cardA || !cardB) return state;
    let next = setCardAt(state, first, cardB);
    next = setCardAt(next, key, cardA);
    next = forgetSlot(next, first);
    next = forgetSlot(next, key);
    return advanceTurn({
      ...next,
      phase: "turn_draw",
      power: null,
      peekFor: null,
      message: "Look & swap done",
    });
  }

  if (power.kind === "double_look_swap") {
    if (state.players[targetId]!.calledCambio && targetId !== playerId) {
      return { ...state, message: "Caller's hand is locked" };
    }
    const already = power.selected.includes(key);
    let selected = already
      ? power.selected.filter((k) => k !== key)
      : [...power.selected, key];
    selected = selected.slice(0, 2);
    const peeked = { ...power.peeked };
    if (!already) peeked[key] = card;

    let next = state;
    if (targetId === playerId && !already) next = knowOwn(next, playerId, slot);

    if (selected.length < 2) {
      return {
        ...next,
        peekFor: { playerId, key, card },
        power: { ...power, selected, peeked },
        message: `Saw ${card.value}. Select one more`,
      };
    }

    const vals = selected.map((k) => peeked[k]?.value).join(" & ");
    return {
      ...next,
      peekFor: null,
      phase: "power_confirm",
      power: { ...power, selected, peeked, canSwap: true },
      message: `Saw ${vals}. Swap or keep?`,
    };
  }

  return state;
}

export function confirmPowerPeek(state: GameState, playerId: PlayerId): GameState {
  if (state.phase !== "power_confirm" || !state.power) return state;
  if (currentPlayerId(state) !== playerId) return state;
  if (state.power.kind !== "peek_own" && state.power.kind !== "peek_opp") {
    return state;
  }
  return advanceTurn({
    ...state,
    phase: "turn_draw",
    power: null,
    peekFor: null,
    message: `${state.players[currentPlayerId(state)]!.name}'s turn…`,
  });
}

export function confirmDoubleSwap(
  state: GameState,
  playerId: PlayerId,
  doSwap: boolean,
): GameState {
  if (state.phase !== "power_confirm" || !state.power) return state;
  if (currentPlayerId(state) !== playerId) return state;
  if (state.power.kind !== "double_look_swap") return state;

  const [a, b] = state.power.selected;
  if (!a || !b) return skipAbility(state, playerId);

  let next = state;
  if (doSwap) {
    const cardA = getCardAt(state, a);
    const cardB = getCardAt(state, b);
    if (cardA && cardB) {
      next = setCardAt(next, a, cardB);
      next = setCardAt(next, b, cardA);
    }
  }

  return advanceTurn({
    ...next,
    phase: "turn_draw",
    power: null,
    peekFor: null,
    message: doSwap ? "Cards swapped" : "Kept as-is",
  });
}

export function callCambio(state: GameState, playerId: PlayerId): GameState {
  if (state.phase !== "turn_draw") return state;
  if (currentPlayerId(state) !== playerId) return state;
  if (state.cambioCaller) return state;

  const next = patchPlayer(state, playerId, { calledCambio: true });
  // Counts the caller's call + each opponent's final turn, then reveal.
  return advanceTurn({
    ...next,
    cambioCaller: playerId,
    finalTurnsLeft: next.turnOrder.length,
    message: `${next.players[playerId]!.name} called KOMBIO!`,
  });
}

function checkAutoCambio(state: GameState, playerId: PlayerId): GameState {
  if (state.cambioCaller) return state;
  if (cardCount(state.players[playerId]!.slots) > 0) return state;

  const next = patchPlayer(state, playerId, { calledCambio: true });
  const withCaller: GameState = {
    ...next,
    cambioCaller: playerId,
    finalTurnsLeft: next.turnOrder.length,
    message: `${state.players[playerId]!.name} shed all cards — KOMBIO!`,
  };
  if (currentPlayerId(withCaller) === playerId) {
    return advanceTurn(withCaller);
  }
  return withCaller;
}

function addPenaltyCard(
  state: GameState,
  playerId: PlayerId,
  card: Card,
): GameState {
  const player = state.players[playerId]!;
  const slots = [...player.slots] as HandSlots;
  const empty = slots.findIndex((c) => c === null);
  if (empty < 0) return state;
  slots[empty] = card;
  return patchPlayer(state, playerId, { slots });
}

export function attemptMatch(
  state: GameState,
  by: PlayerId,
  key: SlotKey,
): GameState {
  if (
    state.phase === "peek" ||
    state.phase === "reveal" ||
    state.phase === "mismatch_resolve"
  ) {
    return state;
  }
  if (state.matchLocked || state.discardPile.length === 0) {
    return { ...state, message: "Nothing to match" };
  }

  const matcher = state.players[by]!;
  if (matcher.calledCambio) return { ...state, message: "Your hand is locked" };
  if (matcher.matchAttemptsThisTurn >= 1) {
    return { ...state, message: "One match attempt per turn" };
  }

  const top = state.discardPile[state.discardPile.length - 1]!;
  const { playerId, slot } = parseSlotKey(key);
  const target = state.players[playerId]!;
  if (target.calledCambio) return { ...state, message: "Caller's cards locked" };

  const targetCard = target.slots[slot];
  if (!targetCard) return { ...state, message: "Empty slot" };

  // Spend attempt
  let next = patchPlayer(state, by, {
    matchAttemptsThisTurn: matcher.matchAttemptsThisTurn + 1,
  });

  if (targetCard.value !== top.value) {
    if (playerId === by) {
      // Incorrect own match — reveal then penalty
      const drawn = drawFromPile(next);
      next = drawn.state;
      if (drawn.card) next = addPenaltyCard(next, by, drawn.card);
      return {
        ...next,
        peekFor: { playerId: by, key, card: targetCard },
        message: `Wrong match (${targetCard.value}). Penalty card.`,
      };
    }

    // Incorrect opponent match — opponent decides
    const pending: PendingMismatch = {
      matcherId: by,
      targetPlayerId: playerId,
      targetSlot: slot,
      revealedCard: targetCard,
    };
    return {
      ...next,
      phase: "mismatch_resolve",
      pendingMismatch: pending,
      peekFor: { playerId, key, card: targetCard },
      message: `${target.name} decides the penalty`,
    };
  }

  // Correct match
  next = {
    ...next,
    matchLocked: true,
    discardPile: [...next.discardPile, targetCard],
  };

  const targetSlots = [...target.slots] as HandSlots;
  targetSlots[slot] = null;
  const targetKnown = { ...target.knownOwn };
  delete targetKnown[slot];
  next = patchPlayer(next, playerId, {
    slots: targetSlots,
    knownOwn: targetKnown,
  });

  if (playerId !== by) {
    const giverSlots = occupiedSlots(next.players[by]!.slots);
    if (giverSlots.length > 0) {
      const giveSlot = giverSlots[giverSlots.length - 1]! as SlotIndex;
      const giveCard = next.players[by]!.slots[giveSlot]!;
      const giverNew = [...next.players[by]!.slots] as HandSlots;
      giverNew[giveSlot] = null;
      const giverKnown = { ...next.players[by]!.knownOwn };
      delete giverKnown[giveSlot];

      const oppSlots = [...next.players[playerId]!.slots] as HandSlots;
      oppSlots[slot] = giveCard;
      const oppKnown = { ...next.players[playerId]!.knownOwn };
      delete oppKnown[slot];

      next = {
        ...next,
        players: {
          ...next.players,
          [by]: {
            ...next.players[by]!,
            slots: giverNew,
            knownOwn: giverKnown,
          },
          [playerId]: {
            ...next.players[playerId]!,
            slots: oppSlots,
            knownOwn: oppKnown,
          },
        },
        message: `${matcher.name} matched ${target.name}'s ${top.value}`,
      };
    }
  } else {
    next = { ...next, message: `${matcher.name} matched ${top.value}` };
  }

  next = checkAutoCambio(next, playerId);
  next = checkAutoCambio(next, by);
  return next;
}

export function resolveMismatch(
  state: GameState,
  by: PlayerId,
  choice: "give_card" | "penalty",
): GameState {
  if (state.phase !== "mismatch_resolve" || !state.pendingMismatch) return state;
  const pending = state.pendingMismatch;
  if (by !== pending.targetPlayerId) return state;

  let next: GameState = {
    ...state,
    pendingMismatch: null,
    peekFor: null,
    phase: state.drawn
      ? "turn_action"
      : state.power
        ? state.power.selected.length && state.power.kind.includes("peek")
          ? "power_confirm"
          : "power_target"
        : "turn_draw",
  };

  // Restore previous phase better: if someone else's turn was in progress
  if (!state.drawn && !state.power) next = { ...next, phase: "turn_draw" };
  else if (state.drawn) next = { ...next, phase: "turn_action" };
  else if (state.power) {
    next = {
      ...next,
      phase: state.power.kind === "double_look_swap" && state.power.selected.length === 2
        ? "power_confirm"
        : "power_target",
    };
  }

  if (choice === "give_card") {
    // Matcher takes the mismatched revealed card into hand; slot emptied then filled with...
    // Rules: opponent decides matcher takes the mismatched card OR returns it + penalty
    const { targetPlayerId, targetSlot, revealedCard, matcherId } = pending;
    const targetSlots = [...next.players[targetPlayerId]!.slots] as HandSlots;
    targetSlots[targetSlot] = null;
    next = patchPlayer(next, targetPlayerId, { slots: targetSlots });

    const matcherSlots = [...next.players[matcherId]!.slots] as HandSlots;
    const empty = matcherSlots.findIndex((c) => c === null);
    if (empty >= 0) {
      matcherSlots[empty] = revealedCard;
      next = patchPlayer(next, matcherId, { slots: matcherSlots });
    }
    next = { ...next, message: `${next.players[matcherId]!.name} takes the mismatched card` };
  } else {
    // Return card (already in place) + penalty from deck
    const drawn = drawFromPile(next);
    next = drawn.state;
    if (drawn.card) next = addPenaltyCard(next, pending.matcherId, drawn.card);
    next = { ...next, message: "Penalty card taken" };
  }

  return next;
}

export function advanceTurn(state: GameState): GameState {
  let next: GameState = {
    ...state,
    drawn: null,
    power: null,
    peekFor: null,
  };

  // If KOMBIO was called, each completed turn (including the call) burns one slot
  if (next.cambioCaller) {
    const left = next.finalTurnsLeft - 1;
    next = { ...next, finalTurnsLeft: left };
    if (left <= 0) {
      return revealHands(next);
    }
  }

  // Next seat clockwise, skipping the caller
  let idx = next.currentTurn;
  for (let i = 0; i < next.turnOrder.length; i++) {
    idx = (idx + 1) % next.turnOrder.length;
    if (next.turnOrder[idx] !== next.cambioCaller) break;
  }

  const players = { ...next.players };
  for (const id of next.turnOrder) {
    players[id] = { ...players[id]!, matchAttemptsThisTurn: 0 };
  }

  const incoming = next.turnOrder[idx]!;
  return {
    ...next,
    players,
    currentTurn: idx,
    phase: "turn_draw" as Phase,
    message: `${players[incoming]!.name}'s turn`,
  };
}

export function revealHands(state: GameState): GameState {
  const scores = computeRoundScores(state.players, state.cambioCaller);
  const winner = lowestScorer(scores);
  return {
    ...state,
    phase: "reveal",
    scores,
    winner,
    drawn: null,
    power: null,
    peekFor: null,
    pendingMismatch: null,
    message: `${state.players[winner]!.name} wins the round`,
  };
}

export { occupiedSlots };
