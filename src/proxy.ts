import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getSupabaseEnvironment } from "@/lib/supabase/env";

export async function proxy(request: NextRequest) {
  const { url, publishableKey } = getSupabaseEnvironment();
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        Object.entries(headers).forEach(([name, value]) => {
          supabaseResponse.headers.set(name, value);
        });
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (
    !claims &&
    (request.nextUrl.pathname === "/dashboard" ||
      request.nextUrl.pathname.startsWith("/dashboard/"))
  ) {
    const redirectResponse = NextResponse.redirect(
      new URL("/login", request.nextUrl.origin),
    );

    supabaseResponse.cookies.getAll().forEach(({ name, value, ...options }) => {
      redirectResponse.cookies.set(name, value, options);
    });

    for (const headerName of ["cache-control", "expires", "pragma"]) {
      const value = supabaseResponse.headers.get(headerName);
      if (value) {
        redirectResponse.headers.set(headerName, value);
      }
    }

    return redirectResponse;
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/login", "/signup", "/dashboard/:path*", "/auth/:path*"],
};
