import { promises as fs } from "fs";
import path from "path";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import type { Room } from "./types";

const PREFIX = "cambio-rooms";
const LOCAL_DIR = path.join(process.cwd(), ".data", "rooms");

function pathname(roomId: string): string {
  return `${PREFIX}/${roomId}.json`;
}

function localPath(roomId: string): string {
  return path.join(LOCAL_DIR, `${roomId}.json`);
}

function useBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export class ConflictError extends Error {
  constructor(message = "Room was updated by someone else") {
    super(message);
    this.name = "ConflictError";
  }
}

async function readStreamText(
  stream: ReadableStream<Uint8Array> | null,
): Promise<string> {
  if (!stream) return "";
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return new TextDecoder().decode(merged);
}

async function loadLocal(roomId: string): Promise<{ room: Room; etag: string } | null> {
  try {
    const raw = await fs.readFile(localPath(roomId), "utf8");
    const room = JSON.parse(raw) as Room;
    return { room, etag: `fs-v${room.version}` };
  } catch {
    return null;
  }
}

async function saveLocal(
  room: Room,
  etag: string | null,
): Promise<{ room: Room; etag: string }> {
  await fs.mkdir(LOCAL_DIR, { recursive: true });

  if (etag) {
    const existing = await loadLocal(room.id);
    if (existing && existing.etag !== etag) {
      throw new ConflictError();
    }
  }

  const next: Room = {
    ...room,
    updatedAt: Date.now(),
    version: room.version + 1,
  };
  // Atomic-ish write
  const tmp = `${localPath(room.id)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(next), "utf8");
  await fs.rename(tmp, localPath(room.id));
  return { room: next, etag: `fs-v${next.version}` };
}

export async function loadRoom(
  roomId: string,
): Promise<{ room: Room; etag: string } | null> {
  if (!useBlob()) return loadLocal(roomId);

  try {
    const result = await get(pathname(roomId), {
      access: "private",
      useCache: false,
    });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const text = await readStreamText(result.stream);
    const room = JSON.parse(text) as Room;
    return { room, etag: result.blob.etag };
  } catch {
    return null;
  }
}

export async function saveRoom(
  room: Room,
  etag: string | null,
): Promise<{ room: Room; etag: string }> {
  if (!useBlob()) return saveLocal(room, etag);

  const next: Room = {
    ...room,
    updatedAt: Date.now(),
    version: room.version + 1,
  };
  const body = JSON.stringify(next);

  try {
    const blob = await put(pathname(room.id), body, {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      ...(etag ? { ifMatch: etag } : {}),
    });
    return { room: next, etag: blob.etag };
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) {
      throw new ConflictError();
    }
    throw error;
  }
}

export async function createRoomBlob(
  room: Room,
): Promise<{ room: Room; etag: string }> {
  if (!useBlob()) {
    const existing = await loadLocal(room.id);
    if (existing) throw new Error("Room already exists");
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    await fs.writeFile(localPath(room.id), JSON.stringify(room), "utf8");
    return { room, etag: `fs-v${room.version}` };
  }

  const body = JSON.stringify(room);
  try {
    const blob = await put(pathname(room.id), body, {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: false,
    });
    return { room, etag: blob.etag };
  } catch (error) {
    throw error instanceof Error ? error : new Error("Failed to create room");
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Load → mutate → save with conflict retries (safe for concurrent peeks/matches). */
export async function mutateRoom(
  roomId: string,
  mutator: (room: Room) => Room,
): Promise<Room> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 10; attempt++) {
    const loaded = await loadRoom(roomId);
    if (!loaded) throw new Error("Room not found");
    try {
      const next = mutator(loaded.room);
      // No-op if mutator returned same reference without changes still OK to save
      const saved = await saveRoom(next, loaded.etag);
      return saved.room;
    } catch (error) {
      lastError = error;
      if (error instanceof ConflictError) {
        await sleep(30 + attempt * 40);
        continue;
      }
      throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new ConflictError();
}
