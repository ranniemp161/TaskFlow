import { useId } from "react";
import { useDialog } from "@/hooks/useDialog";
import type { Task } from "@/lib/types";
import { FormError } from "@/components/ui/Alerts";

type Props = {
  task: Task | null;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Explicit confirmation before a task is permanently deleted. */
export function DeleteTaskDialog({
  task,
  busy,
  error,
  onCancel,
  onConfirm,
}: Props) {
  const ref = useDialog(task !== null);
  const titleId = useId();

  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (busy) event.preventDefault();
        else onCancel();
      }}
    >
      <div className="confirm-icon" aria-hidden="true">
        !
      </div>
      <h1 id={titleId}>Delete this task?</h1>
      <p className="dialog-description">
        “{task?.title}” will be permanently deleted.
      </p>
      <FormError message={error} />
      <div className="dialog-actions">
        {/* The safe choice gets focus, so Enter can't delete by accident. */}
        <button
          className="secondary"
          disabled={busy}
          onClick={onCancel}
          autoFocus
        >
          Keep task
        </button>
        <button className="danger" disabled={busy} onClick={onConfirm}>
          {busy ? "Deleting…" : "Delete task"}
        </button>
      </div>
    </dialog>
  );
}
