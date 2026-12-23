const dashboardPath = "/dashboard";

export function getSafeRedirectPath(
  candidate: string | null,
  requestOrigin: string,
): string {
  if (!candidate) {
    return dashboardPath;
  }

  try {
    const origin = new URL(requestOrigin);
    const target = new URL(candidate, origin);

    if (
      target.origin !== origin.origin ||
      target.pathname !== dashboardPath
    ) {
      return dashboardPath;
    }

    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return dashboardPath;
  }
}
