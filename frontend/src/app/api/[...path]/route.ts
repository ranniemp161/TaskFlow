import { NextResponse, type NextRequest } from "next/server";

type Context = { params: Promise<{ path: string[] }> };

/**
 * Backend-for-frontend proxy: the browser only ever talks to /api/*.
 * The session token lives in an httpOnly cookie that page JavaScript cannot
 * read; this handler forwards it to NestJS as `Authorization: Bearer`.
 */
const SESSION_COOKIE = "taskflow_session";
const UUID = /^[0-9a-f-]{36}$/i;
const AUTH_ROUTES = ["status", "me", "login", "register", "logout"];

function isAllowed(path: string[]) {
  const [first, second] = path;
  if (path.length === 1) return ["users", "projects", "tasks"].includes(first);
  if (path.length === 2 && first === "tasks") return UUID.test(second);
  if (path.length === 2 && first === "auth")
    return AUTH_ROUTES.includes(second);
  return false;
}

// Compare Origin with the Host header, not request.url: the standalone server
// builds request.url from its bind address (e.g. http://0.0.0.0:3000), so
// behind a reverse proxy it never matches the browser's origin. Browsers
// cannot forge Host on cross-site requests; NGINX must forward $http_host.
function isCrossSite(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("host");
  try {
    return !host || new URL(origin).host !== host;
  } catch {
    return true;
  }
}

function json(body: string | null, status: number) {
  return new NextResponse(status === 204 ? null : body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

async function proxy(request: NextRequest, context: Context) {
  const { path } = await context.params;
  if (!isAllowed(path))
    return NextResponse.json({ message: "Not found" }, { status: 404 });
  if (request.method !== "GET" && isCrossSite(request)) {
    return NextResponse.json(
      { message: "Invalid request origin" },
      { status: 403 },
    );
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const route = path.join("/");
  let upstream: Response;
  try {
    const base = process.env.API_BASE_URL || "http://127.0.0.1:3000";
    const target = new URL("/" + route + request.nextUrl.search, base);
    upstream = await fetch(target, {
      method: request.method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: ["GET", "HEAD"].includes(request.method)
        ? undefined
        : await request.text(),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return NextResponse.json(
      {
        message:
          "TaskFlow could not reach the API. Check that the backend is running, then retry.",
      },
      { status: 502 },
    );
  }

  // Sign-in: keep the token in a cookie and hand the browser only the user.
  if ((route === "auth/login" || route === "auth/register") && upstream.ok) {
    const session = (await upstream.json()) as {
      user: unknown;
      token: string;
      expiresAt: string;
    };
    const response = NextResponse.json(
      { user: session.user },
      { status: upstream.status, headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set(SESSION_COOKIE, session.token, {
      httpOnly: true,
      sameSite: "lax",
      // NGINX reports the browser's scheme; plain-HTTP local dev stays usable.
      secure: request.headers.get("x-forwarded-proto") === "https",
      path: "/",
      expires: new Date(session.expiresAt),
    });
    return response;
  }

  const response = json(await upstream.text(), upstream.status);
  // Signed out, or the session expired: drop the cookie.
  if (route === "auth/logout" || upstream.status === 401) {
    response.cookies.delete(SESSION_COOKIE);
  }
  return response;
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as DELETE };
