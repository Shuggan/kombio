import { NextResponse } from "next/server";
import { ConflictError, createRoom } from "@/lib/rooms/actions";
import { buildRoomView } from "@/lib/rooms/view";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { name?: string };
    const name = body.name?.trim() || "Host";
    const { room, token } = await createRoom(name);
    const view = buildRoomView(room, token);
    return NextResponse.json({ token, room: view });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create room";
    const status = error instanceof ConflictError ? 409 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
