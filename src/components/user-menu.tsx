import { LogOut } from "lucide-react";
import type { User } from "@/db/schema";
import { signOut } from "@/app/login/actions";
import { ROLE_LABELS } from "@/lib/roles";
import { Avatar } from "./ui/avatar";
import { cn } from "@/lib/utils";

export function UserMenu({ user, dark }: { user: User; dark?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar name={user.name} />
      <div className="hidden min-w-0 leading-tight sm:block">
        <div className="truncate text-sm font-medium">{user.name}</div>
        <div className={cn("truncate text-xs", dark ? "text-sidebar-fg/70" : "text-muted")}>{ROLE_LABELS[user.role]}</div>
      </div>
      <form action={signOut}>
        <button
          type="submit"
          title="Sign out"
          className={cn(
            "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition",
            dark ? "text-sidebar-fg hover:bg-sidebar-active" : "text-muted hover:bg-surface-2",
          )}
        >
          <LogOut className="h-4 w-4" />
          <span className="sr-only">Sign out</span>
        </button>
      </form>
    </div>
  );
}
