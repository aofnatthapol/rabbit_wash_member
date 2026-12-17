import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

export function PageHeader({ id, title, description, back, action }: {
  id?: string; title: string; description?: string; back?: { href: string; label: string }; action?: ReactNode;
}) {
  return <header className="app-page-header">
    {back && <a href={back.href} className="settings-back"><ArrowLeft size={17} aria-hidden="true" />{back.label}</a>}
    <div className="app-page-heading">
      <div><h1 id={id}>{title}</h1>{description && <p>{description}</p>}</div>
      {action && <div className="app-page-action">{action}</div>}
    </div>
  </header>;
}
