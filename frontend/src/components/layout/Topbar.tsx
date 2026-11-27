type Props = { projectName?: string; userName: string };

export function Topbar({ projectName, userName }: Props) {
  return (
    <header className="topbar">
      <span className="breadcrumb">
        Workspace <span className="slash">/</span>{" "}
        <span className="crumb-current">
          {projectName || "Getting started"}
        </span>
      </span>
      <span className="user-chip">
        <span className="avatar" aria-hidden="true">
          {userName.slice(0, 1)}
        </span>
        {userName}
      </span>
    </header>
  );
}
