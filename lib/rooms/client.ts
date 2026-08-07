"use client";

import { useCallback, useEffect, useState } from "react";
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

export function useRoom(roomId: string | null, token: string | null) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!roomId || !token) return;
    try {
      const res = await fetch(`/api/rooms/${roomId}?token=${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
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
    const id = setInterval(() => void refresh(), 900);
    return () => clearInterval(id);
  }, [refresh, roomId, token]);

  const act = useCallback(
    async (action: GameAction) => {
      if (!roomId || !token) return;
      const res = await fetch(`/api/rooms/${roomId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action }),
      });
      const data = (await res.json()) as { room?: RoomView; error?: string };
      if (!res.ok) {
        if (res.status === 409) {
          await refresh();
          return;
        }
        throw new Error(data.error || "Action failed");
      }
      setRoom(data.room!);
    },
    [roomId, token, refresh],
  );

  const setReady = useCallback(
    async (ready: boolean) => {
      if (!roomId || !token) return;
      const res = await fetch(`/api/rooms/${roomId}/ready`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ready }),
      });
      const data = (await res.json()) as { room?: RoomView; error?: string };
      if (!res.ok) throw new Error(data.error || "Ready failed");
      setRoom(data.room!);
    },
    [roomId, token],
  );

  return { room, error, loading, refresh, act, setReady };
}

export async function apiCreateRoom(name: string) {
  const res = await fetch("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  const data = (await res.json()) as {
    token?: string;
    room?: RoomView;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || "Create failed");
  return data as { token: string; room: RoomView };
}

export async function apiJoinRoom(roomId: string, name: string) {
  const res = await fetch(`/api/rooms/${roomId}/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  const data = (await res.json()) as {
    token?: string;
    room?: RoomView;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || "Join failed");
  return data as { token: string; room: RoomView };
}
