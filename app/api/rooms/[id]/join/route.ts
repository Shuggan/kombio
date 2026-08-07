import { NextResponse } from "next/server";
import { ConflictError, joinRoom } from "@/lib/rooms/actions";
import { buildRoomView } from "@/lib/rooms/view";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { name?: string };
    const name = body.name?.trim() || "Player";
    const { room, token } = await joinRoom(id, name);
    const view = buildRoomView(room, token);
    return NextResponse.json({ token, room: view });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to join";
    const status = error instanceof ConflictError ? 409 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
