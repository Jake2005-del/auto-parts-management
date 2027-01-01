import { cache } from "react";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export const getWorkspaceContext = cache(async () => {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase,
      user,
      authError,
      profile: null,
      profileError: null,
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  return { supabase, user, authError, profile, profileError };
});
