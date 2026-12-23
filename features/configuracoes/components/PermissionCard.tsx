type PermissionCardProps = {
  title: string;
  description: string;
  label: string;
  detail: string;
  automatic: boolean;
  automaticDetail: string;
  unavailable?: string;
  editing: boolean;
  disabled?: boolean;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

export default function PermissionCard({
  title, description, label, detail, automatic, automaticDetail,
  unavailable, editing, disabled, checked, onChange,
}: PermissionCardProps) {
  return (
    <section className="memberPermission" aria-label={title} data-editing={editing}>
      <div className="permissionHeading">
        <b>{title}</b>
        <small>{description}</small>
      </div>
      {automatic ? (
        <div className="permissionRow permissionAutomatic">
          <span aria-hidden="true">✓</span>
          <div><b>Acesso automático</b><small>{automaticDetail}</small></div>
        </div>
      ) : unavailable ? (
        <p className="permissionRow permissionUnavailable" role="status">{unavailable}</p>
      ) : (
        <label className="permissionRow">
          <input type="checkbox" checked={checked} disabled={!editing || disabled}
            onChange={event => onChange(event.currentTarget.checked)} />
          <span><b>{label}</b><small>{detail}</small></span>
        </label>
      )}
    </section>
  );
}
