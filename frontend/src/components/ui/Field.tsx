import { useId, type ReactNode } from "react";

/** Props spread onto the control so its label, hint and error are linked. */
export type ControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid": boolean;
  "data-error"?: string;
};

type Props = {
  label: string;
  /** Shown above the control (so mobile keyboards and autofill don't cover it). */
  hint?: string;
  /**
   * Shown only after the user leaves the field invalid (CSS :user-invalid).
   * Empty for fields that cannot be invalid.
   */
  error: string;
  optional?: boolean;
  children: (control: ControlProps) => ReactNode;
};

/**
 * A labelled form field. Its error stays hidden until the browser's
 * :user-invalid matches; useFieldErrors links it for screen readers then.
 */
export function Field({ label, hint, error, optional, children }: Props) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {optional && <span className="optional"> optional</span>}
      </label>
      {hint && (
        <span id={hintId} className="hint">
          {hint}
        </span>
      )}
      {children({
        id,
        "aria-describedby": hintId,
        "aria-invalid": false,
        "data-error": error ? `${id}-error` : undefined,
      })}
      {error && (
        <p id={`${id}-error`} className="field-error">
          <span role="img" aria-label="Error">
            !
          </span>
          {error}
        </p>
      )}
    </div>
  );
}
