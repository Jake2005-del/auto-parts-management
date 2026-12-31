import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

export function Badge({
  children,
  className,
  tone = "neutral",
}: {
  children: ReactNode;
  className?: string;
  tone?: BadgeTone;
}) {
  const toneClass = tone === "neutral" ? "" : ` badge--${tone}`;

  return (
    <span className={`badge${toneClass}${className ? ` ${className}` : ""}`}>
      {children}
    </span>
  );
}
