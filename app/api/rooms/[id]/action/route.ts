import { NextResponse } from "next/server";
import { applyAction, type GameAction } from "@/lib/rooms/actions";
import { buildRoomView } from "@/lib/rooms/view";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      token?: string;
      action?: GameAction;
    };
    if (!body.token || !body.action) {
      return NextResponse.json({ error: "Missing token or action" }, { status: 400 });
    }
    const room = await applyAction(id, body.token, body.action);
    const view = buildRoomView(room, body.token);
    return NextResponse.json({ room: view });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Action failed";
    // Conflicts are retried inside mutateRoom — if we still fail, ask client to retry quietly
    const isConflict = /updated by someone else|Could not update room/i.test(message);
    return NextResponse.json(
      { error: isConflict ? "RETRY" : message },
      { status: isConflict ? 409 : 400 },
    );
  }
}
