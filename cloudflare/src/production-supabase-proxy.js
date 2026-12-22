const gateway = "https://zicvuuzpzcfeeegwhmif.supabase.co/functions/v1/seungjin-dev-gateway";

async function route(request) {
  const pathname = new URL(request.url).pathname;
  if (pathname === "/health") {
    return Response.json({ ok: true, service: "seungjin-inventory-api", storage: "supabase-postgres", release: "r208-compat" });
  }
  if (pathname !== "/") return new Response(null, { status: 404 });
  if (!["POST", "OPTIONS"].includes(request.method)) return new Response(null, { status: 405 });

  const headers = new Headers();
  for (const name of ["apikey", "authorization", "content-type", "origin", "access-control-request-headers", "access-control-request-method"]) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  try {
    const body = request.method === "POST" ? await request.arrayBuffer() : undefined;
    return await globalThis.fetch(new Request(gateway, { method: request.method, headers, body, redirect: "manual" }));
  } catch (error) {
    console.error("Supabase compatibility gateway failed", error instanceof Error ? error.message : "Unknown error");
    return Response.json({ ok: false, message: "서버에 연결할 수 없습니다. 앱을 다시 열어주세요." }, {
      status: 502, headers: { "Access-Control-Allow-Origin": "https://honeyper.github.io" }
    });
  }
}

export default { fetch: route };
