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

export function useRoom(roomId: string | null, token: string | null) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const roomRef = useRef(room);
  roomRef.current = room;

  const refresh = useCallback(async () => {
    if (!roomId || !token) return;
    try {
      const res = await fetch(
        `/api/rooms/${roomId}?token=${encodeURIComponent(token)}`,
        { cache: "no-store" },
      );
      const data = (await res.json()) as { room?: RoomView; error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to load room");
      setRoom(data.room!);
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
    const id = setInterval(() => {
      // Don't clobber in-flight optimistic updates mid-action
      if (!acting) void refresh();
    }, 1000);
    return () => clearInterval(id);
  }, [refresh, roomId, token, acting]);

  const act = useCallback(
    async (action: GameAction) => {
      if (!roomId || !token) return;
      setActing(true);
      setActionError(null);
      try {
        // Server already retries conflicts; client retries once more on 409
        for (let i = 0; i < 3; i++) {
          try {
            const data = await postJson<{ room: RoomView }>(
              `/api/rooms/${roomId}/action`,
              { token, action },
            );
            setRoom(data.room);
            return;
          } catch (e) {
            const status = (e as Error & { status?: number }).status;
            if (status === 409 && i < 2) {
              await new Promise((r) => setTimeout(r, 80 * (i + 1)));
              continue;
            }
            throw e;
          }
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : "Action failed";
        setActionError(message);
        await refresh();
        throw e;
      } finally {
        setActing(false);
      }
    },
    [roomId, token, refresh],
  );

  const setReady = useCallback(
    async (ready: boolean) => {
      if (!roomId || !token) return;
      setActing(true);
      setActionError(null);
      try {
        const data = await postJson<{ room: RoomView }>(
          `/api/rooms/${roomId}/ready`,
          { token, ready },
        );
        setRoom(data.room);
      } catch (e) {
        setActionError(e instanceof Error ? e.message : "Ready failed");
        await refresh();
      } finally {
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
