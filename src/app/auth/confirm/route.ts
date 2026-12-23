import { NextResponse, type NextRequest } from "next/server";

import { getSafeRedirectPath } from "@/lib/auth/redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");

  if (!tokenHash || type !== "email") {
    return confirmationErrorResponse(request);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: "email",
  });

  if (error) {
    return confirmationErrorResponse(request);
  }

  const nextPath = getSafeRedirectPath(
    request.nextUrl.searchParams.get("next"),
    request.nextUrl.origin,
  );

  return NextResponse.redirect(new URL(nextPath, request.nextUrl.origin));
}

function confirmationErrorResponse(request: NextRequest) {
  return NextResponse.redirect(
    new URL("/login?error=confirmation", request.nextUrl.origin),
  );
}
