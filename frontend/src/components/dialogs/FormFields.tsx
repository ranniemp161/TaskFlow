import { STATUS_OPTIONS, type Task, type User } from "@/lib/types";
import { Field } from "@/components/ui/Field";

// These forms describe other people and work items, not the signed-in user,
// so browser autofill of the user's own details is turned off.

function NameField({ placeholder }: { placeholder: string }) {
  return (
    <Field label="Name" error="Enter a name.">
      {(control) => (
        <input
          {...control}
          autoFocus
          name="name"
          required
          maxLength={255}
          autoComplete="off"
          placeholder={placeholder}
        />
      )}
    </Field>
  );
}

function DescriptionField({ defaultValue = "" }: { defaultValue?: string }) {
  return (
    <Field label="Description" optional error="">
      {(control) => (
        <textarea
          {...control}
          name="description"
          rows={3}
          autoComplete="off"
          defaultValue={defaultValue}
          placeholder="Add a little context…"
        />
      )}
    </Field>
  );
}

export function UserFields() {
  return (
    <>
      <NameField placeholder="Full name" />
      <Field
        label="Email"
        error="Enter an email address in the format name@example.com."
      >
        {(control) => (
          <input
            {...control}
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="off"
            spellCheck={false}
            placeholder="name@example.com"
          />
        )}
      </Field>
    </>
  );
}

export function ProjectFields({ users }: { users: User[] }) {
  return (
    <>
      <NameField placeholder="e.g. Website launch" />
      <DescriptionField />
      <Field label="Project owner" error="Choose who owns this project.">
        {(control) => (
          <select
            {...control}
            name="ownerId"
            required
            defaultValue={users[0]?.id}
          >
            {users.map((user) => (
              <option value={user.id} key={user.id}>
                {user.name} ({user.email})
              </option>
            ))}
          </select>
        )}
      </Field>
    </>
  );
}

export function TaskFields({
  users,
  editing,
}: {
  users: User[];
  editing: Task | null;
}) {
  return (
    <>
      <Field label="Title" error="Give the task a title.">
        {(control) => (
          <input
            {...control}
            autoFocus
            name="title"
            required
            maxLength={255}
            autoComplete="off"
            defaultValue={editing?.title}
            placeholder="What needs to get done?"
          />
        )}
      </Field>
      <DescriptionField defaultValue={editing?.description || ""} />
      <div className="field-row">
        <Field label="Assignee" error="">
          {(control) => (
            <select
              {...control}
              name="assigneeId"
              defaultValue={editing?.assigneeId || ""}
            >
              <option value="">Unassigned</option>
              {users.map((user) => (
                <option value={user.id} key={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        {editing && (
          <Field label="Status" error="">
            {(control) => (
              <select {...control} name="status" defaultValue={editing.status}>
                {STATUS_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
      </div>
    </>
  );
}
