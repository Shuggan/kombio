import { get, head, put, BlobPreconditionFailedError } from "@vercel/blob";
import type { Room } from "./types";

const PREFIX = "cambio-rooms";

function pathname(roomId: string): string {
  return `${PREFIX}/${roomId}.json`;
}

type MemoryEntry = { room: Room; etag: string };

const memory = globalThis as typeof globalThis & {
  __cambioRooms?: Map<string, MemoryEntry>;
};

function mem(): Map<string, MemoryEntry> {
  if (!memory.__cambioRooms) memory.__cambioRooms = new Map();
  return memory.__cambioRooms;
}

function useBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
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

export async function loadRoom(
  roomId: string,
): Promise<{ room: Room; etag: string } | null> {
  if (!useBlob()) {
    const entry = mem().get(roomId);
    return entry ?? null;
  }

  try {
    const result = await get(pathname(roomId), {
      access: "private",
      useCache: false,
    });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const text = await readStreamText(result.stream);
    const room = JSON.parse(text) as Room;
    const etag = result.blob.etag;
    return { room, etag };
  } catch {
    return null;
  }
}

export async function saveRoom(
  room: Room,
  etag: string | null,
): Promise<{ room: Room; etag: string }> {
  const next: Room = {
    ...room,
    updatedAt: Date.now(),
    version: room.version + 1,
  };
  const body = JSON.stringify(next);

  if (!useBlob()) {
    const newEtag = `mem-${next.version}-${Date.now()}`;
    mem().set(room.id, { room: next, etag: newEtag });
    return { room: next, etag: newEtag };
  }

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
      throw new ConflictError("Room was updated by someone else");
    }
    throw error;
  }
}

export async function createRoomBlob(room: Room): Promise<{ room: Room; etag: string }> {
  const body = JSON.stringify(room);

  if (!useBlob()) {
    const etag = `mem-${room.version}-${Date.now()}`;
    mem().set(room.id, { room, etag });
    return { room, etag };
  }

  // Ensure we don't overwrite an existing room id
  try {
    await head(pathname(room.id));
    throw new Error("Room already exists");
  } catch (e) {
    if (e instanceof Error && e.message === "Room already exists") throw e;
    // head throws when missing — continue
  }

  const blob = await put(pathname(room.id), body, {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: false,
  });
  return { room, etag: blob.etag };
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export async function updateRoom(
  roomId: string,
  mutator: (room: Room) => Room,
): Promise<Room> {
  const loaded = await loadRoom(roomId);
  if (!loaded) throw new Error("Room not found");
  const mutated = mutator(loaded.room);
  const saved = await saveRoom(mutated, loaded.etag);
  return saved.room;
}
