"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { PlayingCard } from "@/components/game/PlayingCard";
import {
  apiCreateRoom,
  apiJoinRoom,
  loadToken,
  saveToken,
} from "@/lib/rooms/client";
import type { CardValue } from "@/lib/game/types";

export function HomeScreen() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [joinId, setJoinId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function host() {
    setBusy(true);
    setError(null);
    try {
      const { token, room } = await apiCreateRoom(name || "Host");
      saveToken(room.id, token);
      router.push(`/r/${room.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function join() {
    const id = joinId.trim();
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      const existing = loadToken(id);
      if (existing) {
        router.push(`/r/${id}`);
        return;
      }
      const { token, room } = await apiJoinRoom(id, name || "Player");
      saveToken(room.id, token);
      router.push(`/r/${room.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex h-dvh w-full flex-col items-center justify-center overflow-hidden bg-black text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,#141414_0%,#050505_70%)]" />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 flex w-full max-w-sm flex-col items-center gap-6 px-6"
      >
        <div className="flex items-end gap-2">
          {([-1, 7, 14] as CardValue[]).map((v, i) => (
            <motion.div
              key={v}
              initial={{ y: 20, opacity: 0, rotate: -8 }}
              animate={{
                y: 0,
                opacity: 1,
                rotate: i === 1 ? 0 : i === 0 ? -8 : 8,
              }}
              transition={{ delay: 0.1 + i * 0.06 }}
            >
              <PlayingCard
                card={{ id: `d-${v}`, value: v }}
                faceUp
                flipping
                size="md"
              />
            </motion.div>
          ))}
        </div>

        <h1 className="font-[family-name:var(--font-display)] text-5xl font-black tracking-tight">
          CAMBIO
        </h1>

        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          maxLength={16}
          className="h-11 w-full rounded-full border border-white/15 bg-white/5 px-5 text-sm outline-none placeholder:text-white/30 focus:border-white/35"
        />

        <Button
          disabled={busy}
          className="h-11 w-full rounded-full bg-white font-semibold text-black hover:bg-neutral-200"
          onClick={() => void host()}
        >
          Host game
        </Button>

        <div className="flex w-full items-center gap-2">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-[10px] uppercase tracking-widest text-white/30">or</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <div className="flex w-full gap-2">
          <input
            value={joinId}
            onChange={(e) => setJoinId(e.target.value)}
            placeholder="Room code"
            className="h-11 flex-1 rounded-full border border-white/15 bg-white/5 px-5 text-sm outline-none placeholder:text-white/30 focus:border-white/35"
          />
          <Button
            disabled={busy || !joinId.trim()}
            className="h-11 rounded-full bg-white/10 px-5 text-white hover:bg-white/15"
            onClick={() => void join()}
          >
            Join
          </Button>
        </div>

        {error && <p className="text-sm text-red-400">{error}</p>}
      </motion.div>
    </div>
  );
}

export function LobbyPanel({
  roomId,
  isHost,
  players,
  youReady,
  allReady,
  seatsOpen,
  onReady,
}: {
  roomId: string;
  isHost: boolean;
  players: Array<{ id: string; name: string; ready: boolean; isYou: boolean; isHost: boolean }>;
  youReady: boolean;
  allReady: boolean;
  seatsOpen: number;
  onReady: (ready: boolean) => void;
}) {
  const joinUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/r/${roomId}`;
  }, [roomId]);

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-5 px-4">
      {isHost && joinUrl && (
        <div className="rounded-2xl bg-white p-4">
          <QRCodeSVG value={joinUrl} size={180} level="M" />
        </div>
      )}

      <div className="text-center">
        <p className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-wide">
          {roomId}
        </p>
        <p className="mt-1 text-xs text-white/40">
          {seatsOpen > 0
            ? `${players.length}/4 joined · scan QR to join`
            : allReady
              ? "All ready — dealing…"
              : `${players.filter((p) => p.ready).length}/4 ready — everyone tap Ready`}
        </p>
      </div>

      <ul className="w-full space-y-2">
        {players.map((p) => (
          <li
            key={p.id}
            className="flex items-center justify-between rounded-xl bg-white/5 px-4 py-3 text-sm"
          >
            <span>
              {p.name}
              {p.isYou ? " (you)" : ""}
              {p.isHost ? " · host" : ""}
            </span>
            <span className={p.ready ? "text-emerald-400" : "text-white/30"}>
              {p.ready ? "Ready" : "…"}
            </span>
          </li>
        ))}
        {Array.from({ length: seatsOpen }).map((_, i) => (
          <li
            key={`empty-${i}`}
            className="rounded-xl border border-dashed border-white/10 px-4 py-3 text-sm text-white/25"
          >
            Empty seat
          </li>
        ))}
      </ul>

      <Button
        className="h-11 w-full rounded-full bg-white font-semibold text-black hover:bg-neutral-200"
        onClick={() => onReady(!youReady)}
      >
        {youReady ? "Unready" : "Ready"}
      </Button>

      <p className="text-center text-[11px] text-white/30">
        Game starts when 4 players are ready
      </p>
    </div>
  );
}
