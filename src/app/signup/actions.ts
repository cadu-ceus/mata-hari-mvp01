"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { submitAccessRequest, TEAMS } from "@/lib/accounts";
import { clearToken, readToken } from "@/lib/session";

const text = (message: string) => z.string().trim().min(1, message).max(80, "Use 80 characters or fewer.");
const Details = z.object({
  firstName: text("Enter your first name."),
  lastName: text("Enter your last name."),
  team: z.enum(TEAMS, "Choose a team."),
  referredBy: text("Enter the name of the person who asked you."),
  consent: z.literal("on", "Tick the box to continue."),
});

export type DetailsState = { errors?: Partial<Record<keyof z.infer<typeof Details>, string[]>> };

export async function sendRequest(_prev: DetailsState, formData: FormData): Promise<DetailsState> {
  const profile = await readToken("signup");
  if (!profile) redirect("/login?notice=expired");
  const parsed = Details.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors };
  const { firstName, lastName, team, referredBy } = parsed.data;
  await submitAccessRequest(await getDb(), profile, { firstName, lastName, team, referredBy });
  await clearToken("signup");
  redirect("/signup/waiting");
}
