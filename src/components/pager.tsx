import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Previous/next links that keep the current query string. */
export function Pager({ page, pages, href }: { page: number; pages: number; href: (n: number) => string }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm">
      <span className="text-muted">
        Page {page} of {pages}
      </span>
      <div className="flex gap-2">
        <Link href={href(page - 1)} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), page <= 1 && "pointer-events-none opacity-50")}>
          Previous
        </Link>
        <Link href={href(page + 1)} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), page >= pages && "pointer-events-none opacity-50")}>
          Next
        </Link>
      </div>
    </div>
  );
}

export function paginate<T>(rows: T[], pageParam: unknown, size: number) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(pages, Math.max(1, Number(pageParam) || 1));
  return { page, pages, slice: rows.slice((page - 1) * size, page * size) };
}

export function pageHref(base: string, sp: Record<string, string | string[] | undefined>) {
  return (n: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && v && k !== "page") p.set(k, v);
    p.set("page", String(n));
    return `${base}?${p}`;
  };
}
