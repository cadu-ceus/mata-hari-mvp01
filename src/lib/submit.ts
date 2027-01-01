import { startTransition, type FormEvent } from "react";

/**
 * Runs a form action without React's automatic form reset. The reset puts
 * controlled selects and checkboxes back to their first state on screen while
 * the component still holds the person's choice.
 */
export const keepValues = (action: (formData: FormData) => void) => (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  const formData = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
  startTransition(() => action(formData));
};
