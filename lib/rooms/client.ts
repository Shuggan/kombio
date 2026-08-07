"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GameAction } from "@/lib/rooms/actions";
import type { RoomView } from "@/lib/rooms/types";

function tokenKey(roomId: string) {
  return `cambio-token:${roomId}`;
}

export function loadToken(roomId: string): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(tokenKey(roomId));
}

export function saveToken(roomId: string, token: string) {
  localStorage.setItem(tokenKey(roomId), token);
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    const err = new Error(data.error || "Request failed") as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return data;
}

function optimisticApply(room: RoomView, action: GameAction): RoomView {
  if (action.type === "peek_done" && room.game) {
    return {
      ...room,
      players: room.players.map((p) =>
        p.isYou ? { ...p, peekedDone: true } : p,
      ),
    };
  }
  if (action.type === "play_again") {
    return {
      ...room,
      status: "lobby",
      game: null,
      players: room.players.map((p) => ({
        ...p,
        ready: p.isHost,
        peekedDone: false,
      })),
    };
  }
  return room;
}

export function useRoom(roomId: string | null, token: string | null) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const versionRef = useRef(0);
  const actingRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!roomId || !token) return;
    try {
      const res = await fetch(
        `/api/rooms/${roomId}?token=${encodeURIComponent(token)}&_=${Date.now()}`,
        { cache: "no-store" },
      );
      const data = (await res.json()) as { room?: RoomView; error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to load room");
      const next = data.room!;
      // Don't regress while an optimistic action is in flight unless server is ahead
      if (actingRef.current && next.version < versionRef.current) return;
      versionRef.current = Math.max(versionRef.current, next.version);
      setRoom(next);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [roomId, token]);

  useEffect(() => {
    void refresh();
    if (!roomId || !token) return;
    const id = setInterval(() => void refresh(), 400);
    return () => clearInterval(id);
  }, [refresh, roomId, token]);

  const act = useCallback(
    async (action: GameAction) => {
      if (!roomId || !token) return;
      actingRef.current = true;
      setActing(true);
      setActionError(null);

      // Optimistic UI so everyone feels instant
      setRoom((prev) => {
        if (!prev) return prev;
        const optimistic = optimisticApply(prev, action);
        versionRef.current = Math.max(versionRef.current, optimistic.version);
        return optimistic;
      });

      try {
        // Server serializes + retries; client also retries silently
        for (let i = 0; i < 8; i++) {
          try {
            const data = await postJson<{ room: RoomView }>(
              `/api/rooms/${roomId}/action`,
              { token, action },
            );
            versionRef.current = Math.max(versionRef.current, data.room.version);
            setRoom(data.room);
            setActionError(null);
            return;
          } catch (e) {
            const status = (e as Error & { status?: number }).status;
            const msg = e instanceof Error ? e.message : "";
            // Never surface conflict noise — keep retrying
            if (
              (status === 409 ||
                /updated by someone else|RETRY/i.test(msg)) &&
              i < 7
            ) {
              await new Promise((r) => setTimeout(r, 50 + i * 40));
              continue;
            }
            throw e;
          }
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : "Action failed";
        // Still hide conflict wording
        if (!/updated by someone else|RETRY/i.test(message)) {
          setActionError(message);
        }
        await refresh();
      } finally {
        actingRef.current = false;
        setActing(false);
      }
    },
    [roomId, token, refresh],
  );

  const setReady = useCallback(
    async (ready: boolean) => {
      if (!roomId || !token) return;
      actingRef.current = true;
      setActing(true);
      setActionError(null);

      setRoom((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          players: prev.players.map((p) =>
            p.isYou ? { ...p, ready } : p,
          ),
        };
      });

      try {
        for (let i = 0; i < 8; i++) {
          try {
            const data = await postJson<{ room: RoomView }>(
              `/api/rooms/${roomId}/ready`,
              { token, ready },
            );
            versionRef.current = Math.max(versionRef.current, data.room.version);
            setRoom(data.room);
            return;
          } catch (e) {
            const status = (e as Error & { status?: number }).status;
            const msg = e instanceof Error ? e.message : "";
            if (
              (status === 409 ||
                /updated by someone else|RETRY/i.test(msg)) &&
              i < 7
            ) {
              await new Promise((r) => setTimeout(r, 50 + i * 40));
              continue;
            }
            throw e;
          }
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : "Ready failed";
        if (!/updated by someone else|RETRY/i.test(message)) {
          setActionError(message);
        }
        await refresh();
      } finally {
        actingRef.current = false;
        setActing(false);
      }
    },
    [roomId, token, refresh],
  );

  return {
    room,
    error,
    actionError,
    loading,
    acting,
    refresh,
    act,
    setReady,
  };
}

export async function apiCreateRoom(name: string) {
  return postJson<{ token: string; room: RoomView }>("/api/rooms", { name });
}

export async function apiJoinRoom(roomId: string, name: string) {
  return postJson<{ token: string; room: RoomView }>(
    `/api/rooms/${roomId}/join`,
    { name },
  );
}
