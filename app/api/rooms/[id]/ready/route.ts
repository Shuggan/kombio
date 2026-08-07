import { NextResponse } from "next/server";
import { ConflictError, setReady } from "@/lib/rooms/actions";
import { buildRoomView } from "@/lib/rooms/view";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { token?: string; ready?: boolean };
    if (!body.token) {
      return NextResponse.json({ error: "Missing token" }, { status: 401 });
    }
    const room = await setReady(id, body.token, body.ready !== false);
    const view = buildRoomView(room, body.token);
    return NextResponse.json({ room: view });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed";
    const status = error instanceof ConflictError ? 409 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
