import { NextResponse } from "next/server";
import { getView } from "@/lib/rooms/actions";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const token = new URL(request.url).searchParams.get("token");
  if (!token) {
    return NextResponse.json({ error: "Missing token" }, { status: 401 });
  }

  const view = await getView(id, token);
  if (!view) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  return NextResponse.json(
    { room: view },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
