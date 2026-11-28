import { NavLink, Link } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../auth/AuthContext";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors ${
    isActive
      ? "bg-primary/10 text-primary"
      : "text-text-secondary hover:bg-primary/5 hover:text-primary"
  }`;

export function AppLayout({ children }: { children: ReactNode }) {
  const { lock } = useAuth();

  return (
    <div className="min-h-screen bg-background pb-20 md:pb-0">
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link className="flex items-center gap-3" to="/">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-lg font-bold text-white">
              B
            </span>
            <span>
              <span className="block text-base font-bold leading-tight text-primary">BolKhaata</span>
              <span className="hidden text-xs text-text-secondary sm:block">Shop accounts</span>
            </span>
          </Link>
          <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
            <NavLink className={navClass} end to="/">Dashboard</NavLink>
            <NavLink className={navClass} to="/voice">Voice entry</NavLink>
          </nav>
          <button
            className="min-h-11 rounded-xl border border-border px-3 text-sm font-semibold text-primary hover:bg-white focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => {
              void lock().catch((error: unknown) => {
                console.error("Unable to lock BolKhaata:", error);
              });
            }}
            type="button"
          >
            Lock App
          </button>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</div>
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-2 border-t border-border bg-white px-3 pb-[env(safe-area-inset-bottom)] pt-2 md:hidden"
      >
        <NavLink className={navClass} end to="/">
          <span aria-hidden="true">⌂</span> Dashboard
        </NavLink>
        <NavLink className={navClass} to="/voice">
          <span aria-hidden="true">●</span> Voice entry
        </NavLink>
      </nav>
    </div>
  );
}
