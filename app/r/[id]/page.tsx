"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { MultiplayerTable } from "@/components/game/MultiplayerTable";
import {
  apiJoinRoom,
  loadToken,
  saveToken,
  useRoom,
} from "@/lib/rooms/client";
import { Button } from "@/components/ui/button";

export default function RoomPage() {
  const params = useParams<{ id: string }>();
  const roomId = params.id;
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [needsJoin, setNeedsJoin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    const existing = loadToken(roomId);
    if (existing) {
      setToken(existing);
      setNeedsJoin(false);
    } else {
      setNeedsJoin(true);
    }
  }, [roomId]);

  const { room, error, actionError, loading, acting, act, setReady } = useRoom(
    roomId,
    token,
  );

  async function join() {
    setBusy(true);
    setJoinError(null);
    try {
      const res = await apiJoinRoom(roomId, name || "Player");
      saveToken(roomId, res.token);
      setToken(res.token);
      setNeedsJoin(false);
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : "Join failed");
    } finally {
      setBusy(false);
    }
  }

  if (needsJoin && !token) {
    return (
      <div className="flex h-dvh items-center justify-center bg-black px-6 text-white">
        <div className="flex w-full max-w-sm flex-col gap-4">
          <h1 className="font-[family-name:var(--font-display)] text-center text-3xl font-black">
            Join {roomId}
          </h1>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            maxLength={16}
            className="h-11 rounded-full border border-white/15 bg-white/5 px-5 text-sm outline-none placeholder:text-white/30"
          />
          <Button
            disabled={busy}
            className="h-11 rounded-full bg-white font-semibold text-black"
            onClick={() => void join()}
          >
            Join game
          </Button>
          {joinError && <p className="text-center text-sm text-red-400">{joinError}</p>}
        </div>
      </div>
    );
  }

  if (loading && !room) {
    return (
      <div className="flex h-dvh items-center justify-center bg-black text-white/40">
        Loading…
      </div>
    );
  }

  if (error && !room) {
    return (
      <div className="flex h-dvh items-center justify-center bg-black text-red-400">
        {error}
      </div>
    );
  }

  if (!room) return null;

  return (
    <MultiplayerTable
      room={room}
      onReady={(ready) => void setReady(ready)}
      onAction={act}
      actionError={actionError}
      acting={acting}
    />
  );
}
