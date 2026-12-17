import type { LucideIcon } from "lucide-react";

/**
 * Ikona „Dynamiczne powiększanie” jak w Adobe Acrobat: lupa, w której są dwie strzałki w górę i w dół.
 * Ma ten sam interfejs co ikony lucide (size, strokeWidth, className), więc można jej użyć w rejestrze poleceń.
 */
function DynZoom({ size = 16, strokeWidth = 2, className }: { size?: number | string; strokeWidth?: number | string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="7.5" />
      <path d="M16 16l5.5 5.5" />
      <path d="M10.5 6.4v8.2" />
      <path d="M8.2 8.6l2.3-2.3 2.3 2.3" />
      <path d="M8.2 12.4l2.3 2.3 2.3-2.3" />
    </svg>
  );
}

export const DynZoomIcon = DynZoom as unknown as LucideIcon;
