"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { sendRequest, type DetailsState } from "../actions";
import { GoogleMark } from "@/components/auth-ui";
import { Button } from "@/components/ui/button";
import { keepValues } from "@/lib/submit";

const FIELD =
  "h-[46px] w-full rounded-xl border border-border bg-surface px-3.5 text-[15px] placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand/40";

function Field({ label, error, children }: { label: string; error?: string[]; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {error && <span className="mt-1.5 block text-[13px] text-bad">{error[0]}</span>}
    </label>
  );
}

export function DetailsForm(props: { email: string; firstName: string; lastName: string; teams: string[] }) {
  const [state, action, pending] = useActionState<DetailsState, FormData>(sendRequest, {});
  const [form, setForm] = useState({
    firstName: props.firstName,
    lastName: props.lastName,
    team: "",
    referredBy: "",
    consent: false,
  });
  const bind = (name: "firstName" | "lastName" | "team" | "referredBy") => ({
    name,
    value: form[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [name]: e.target.value }),
    className: FIELD,
  });
  const errors = state.errors ?? {};
  return (
    <form onSubmit={keepValues(action)} className="flex flex-col gap-[18px]">
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 rounded-xl bg-surface-2 px-3.5 text-sm">
        <GoogleMark />
        <span className="min-w-0 flex-1 break-all font-medium">{props.email}</span>
        <a href="/login/google" className="py-3 font-medium text-brand hover:underline">
          Change
        </a>
      </div>
      <div className="grid grid-cols-2 gap-3.5">
        <Field label="First name" error={errors.firstName}>
          <input {...bind("firstName")} autoComplete="given-name" maxLength={80} />
        </Field>
        <Field label="Last name" error={errors.lastName}>
          <input {...bind("lastName")} autoComplete="family-name" maxLength={80} />
        </Field>
      </div>
      <Field label="Which team are you joining?" error={errors.team}>
        <select {...bind("team")}>
          <option value="">Choose a team</option>
          {props.teams.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </Field>
      <Field label="Who asked you to sign up?" error={errors.referredBy}>
        <input {...bind("referredBy")} placeholder="Name of your team lead" autoComplete="off" maxLength={80} />
      </Field>
      <div>
        <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed">
          <input
            type="checkbox"
            name="consent"
            checked={form.consent}
            onChange={(e) => setForm({ ...form, consent: e.target.checked })}
            className="mt-0.5 h-5 w-5 shrink-0 accent-brand"
          />
          <span>
            I agree that my details will be used to check and manage my account, as the{" "}
            <a href="/privacy" target="_blank" className="font-medium text-brand hover:underline">
              privacy policy
            </a>{" "}
            explains.
          </span>
        </label>
        {errors.consent && <p className="mt-1.5 text-[13px] text-bad">{errors.consent[0]}</p>}
      </div>
      <Button type="submit" size="lg" disabled={pending}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        Send request
      </Button>
    </form>
  );
}
