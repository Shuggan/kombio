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

type LockMap = Map<string, Promise<void>>;

const g = globalThis as typeof globalThis & {
  __cambioRoomLocks?: LockMap;
};

function locks(): LockMap {
  if (!g.__cambioRoomLocks) g.__cambioRoomLocks = new Map();
  return g.__cambioRoomLocks;
}

/** Serialize all mutations for a room within this server process. */
async function withRoomLock<T>(roomId: string, fn: () => Promise<T>): Promise<T> {
  const map = locks();
  const prev = map.get(roomId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = prev.then(() => gate);
  map.set(roomId, tail);

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (map.get(roomId) === tail) {
      map.delete(roomId);
    }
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

/** Local write under lock — always overwrite latest (lock makes it safe). */
async function saveLocalUnlocked(room: Room): Promise<{ room: Room; etag: string }> {
  await fs.mkdir(LOCAL_DIR, { recursive: true });
  const next: Room = {
    ...room,
    updatedAt: Date.now(),
    version: room.version + 1,
  };
  const tmp = `${localPath(room.id)}.${process.pid}.${Date.now()}.tmp`;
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

async function saveBlob(
  room: Room,
  etag: string | null,
): Promise<{ room: Room; etag: string }> {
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
  return withRoomLock(room.id, async () => {
    if (!useBlob()) {
      const existing = await loadLocal(room.id);
      if (existing) throw new Error("Room already exists");
      await fs.mkdir(LOCAL_DIR, { recursive: true });
      await fs.writeFile(localPath(room.id), JSON.stringify(room), "utf8");
      return { room, etag: `fs-v${room.version}` };
    }

    const body = JSON.stringify(room);
    const blob = await put(pathname(room.id), body, {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: false,
    });
    return { room, etag: blob.etag };
  });
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Load → mutate → save.
 * Serialized per room in-process; retries Blob CAS conflicts across instances.
 * Never throws ConflictError to callers — keeps retrying until applied.
 */
export async function mutateRoom(
  roomId: string,
  mutator: (room: Room) => Room,
): Promise<Room> {
  return withRoomLock(roomId, async () => {
    // Local: single-threaded via lock — one read/modify/write is enough
    if (!useBlob()) {
      const loaded = await loadLocal(roomId);
      if (!loaded) throw new Error("Room not found");
      const next = mutator(loaded.room);
      const saved = await saveLocalUnlocked(next);
      return saved.room;
    }

    // Blob: may race other serverless instances — retry CAS
    let lastError: unknown;
    for (let attempt = 0; attempt < 40; attempt++) {
      const loaded = await loadRoom(roomId);
      if (!loaded) throw new Error("Room not found");
      try {
        const next = mutator(loaded.room);
        const saved = await saveBlob(next, loaded.etag);
        return saved.room;
      } catch (error) {
        lastError = error;
        if (error instanceof ConflictError) {
          await sleep(20 + Math.floor(Math.random() * 40) + attempt * 15);
          continue;
        }
        throw error;
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error("Could not update room — try again");
  });
}
