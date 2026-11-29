import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-sm text-brand">404</p>
      <h1 className="mt-2 text-2xl font-semibold">Not found, or not yours to see</h1>
      <p className="mt-2 max-w-md text-sm text-muted">
        This page doesn&apos;t exist, or it belongs to a principal environment your account can&apos;t enter.
      </p>
      <Link href="/" className={buttonVariants({ variant: "secondary", className: "mt-6" })}>
        Back to Command Center
      </Link>
    </div>
  );
}
