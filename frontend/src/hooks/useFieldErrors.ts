import { useEffect, useRef } from "react";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isControl(target: EventTarget | null): target is Control {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  );
}

/**
 * Keeps aria-invalid in step with the visual :user-invalid state, and lists a
 * field's error message (the id in its data-error) in aria-describedby only
 * while it is shown: hidden text referenced there would still be read out.
 * Attach the returned ref to an element that stays mounted (form or dialog).
 */
export function useFieldErrors<T extends HTMLElement>() {
  const ref = useRef<T>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    const sync = (event: Event) => {
      const el = event.target;
      if (!isControl(el)) return;
      const invalid = el.matches(":user-invalid");
      el.setAttribute("aria-invalid", String(invalid));
      const errorId = el.dataset.error;
      if (!errorId) return;
      const ids = (el.getAttribute("aria-describedby") ?? "")
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (invalid) ids.push(errorId);
      if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
      else el.removeAttribute("aria-describedby");
    };

    // blur shows an error, input clears it, and a failed submit fires
    // 'invalid' on every failing field. blur and invalid don't bubble.
    root.addEventListener("blur", sync, true);
    root.addEventListener("change", sync, true);
    root.addEventListener("invalid", sync, true);
    root.addEventListener("input", sync);
    return () => {
      root.removeEventListener("blur", sync, true);
      root.removeEventListener("change", sync, true);
      root.removeEventListener("invalid", sync, true);
      root.removeEventListener("input", sync);
    };
  }, []);

  return ref;
}
