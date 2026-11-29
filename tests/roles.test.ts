import { describe, expect, it } from "vitest";
import { can, landingArea } from "@/lib/roles";

describe("permission matrix", () => {
  it("lets each module administrator manage only their own module", () => {
    expect(can("machinery_admin", "machinery", "approve")).toBe(true);
    expect(can("machinery_admin", "watchers")).toBe(false);
    expect(can("watcher_admin", "watchers", "approve")).toBe(true);
    expect(can("watcher_admin", "poll")).toBe(false);
    expect(can("research_admin", "poll", "approve")).toBe(true);
    expect(can("verification_officer", "verifier", "approve")).toBe(true);
    expect(can("verification_officer", "machinery")).toBe(false);
  });

  it("keeps principals to summaries and the DPO read-only", () => {
    expect(can("principal", "dashboard")).toBe(true);
    for (const m of ["machinery", "watchers", "poll", "verifier", "audit", "users"] as const) {
      expect(can("principal", m)).toBe(false);
    }
    for (const m of ["machinery", "watchers", "poll", "verifier"] as const) {
      expect(can("dpo", m, "view")).toBe(true);
      expect(can("dpo", m, "manage")).toBe(false);
      expect(can("dpo", m, "approve")).toBe(false);
    }
  });

  it("sends enumerators straight to The Poll", () => {
    expect(landingArea("enumerator")).toBe("poll");
    expect(landingArea("system_admin")).toBe("dashboard");
  });
});
