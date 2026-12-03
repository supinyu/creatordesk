import type { NextRequest } from "next/server";

const BACKEND_URL = (
  process.env.SEEDANCE_BACKEND_URL || "http://127.0.0.1:8875"
).replace(/\/+$/, "");

const FORWARD_HEADERS = [
  "content-type",
  "content-length",
  "authorization",
  "x-seedance-server-key",
  "x-ark-base",
  "x-tos-config",
  "x-tts-key",
  "x-asr-key",
  "range",
  "if-range",
];

const RESPONSE_HEADERS = [
  "content-type",
  "content-length",
  "cache-control",
  "accept-ranges",
  "content-range",
];

// 部署时由 Next.js 服务端注入，浏览器无需也不应感知该令牌。
const STUDIO_ACCESS_TOKEN = process.env.STUDIO_ACCESS_TOKEN?.trim();

async function proxy(request: NextRequest, path: string[], method: string) {
  const target = `${BACKEND_URL}/api/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;

  const headers = new Headers();
  if (STUDIO_ACCESS_TOKEN) {
    headers.set("X-Studio-Token", STUDIO_ACCESS_TOKEN);
  }
  for (const name of FORWARD_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  const hasBody = !["GET", "HEAD"].includes(method);
  if (hasBody && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  try {
    const upstream = await fetch(target, {
      method,
      headers,
      body: hasBody ? request.body : undefined,
      // Required by Node's fetch when streaming a request body.
      duplex: "half",
      redirect: "manual",
      cache: "no-store",
    } as RequestInit & { duplex: "half" });

    const responseHeaders = new Headers();
    for (const name of RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    responseHeaders.set("Cache-Control", "no-store");

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch {
    return Response.json(
      {
        error: {
          message:
            "无法连接后端服务，请确认 FastAPI 服务已启动（默认 127.0.0.1:8875，可用 SEEDANCE_BACKEND_URL 配置）。",
        },
      },
      { status: 502 },
    );
  }
}

type RouteContext = { params: Promise<{ path: string[] }> };

async function handle(request: NextRequest, context: RouteContext, method: string) {
  const { path } = await context.params;
  return proxy(request, path, method);
}

export async function GET(request: NextRequest, context: RouteContext) {
  return handle(request, context, "GET");
}

export async function POST(request: NextRequest, context: RouteContext) {
  return handle(request, context, "POST");
}

export async function PUT(request: NextRequest, context: RouteContext) {
  return handle(request, context, "PUT");
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  return handle(request, context, "PATCH");
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  return handle(request, context, "DELETE");
}
