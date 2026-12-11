import type { Toast } from "../lib/useToasts";
import { IconButton } from "./Controls";
import { Icon } from "./Icons";

type Props = { toasts: Toast[]; onDismiss: (id: number) => void };

/** Bottom-center stack, newest at the bottom. Live regions stay mounted so updates are announced. */
export default function Toasts({ toasts, onDismiss }: Props) {
  const render = (toast: Toast) => (
    <div key={toast.id} className={`toast toast-${toast.kind}`}>
      <Icon name={toast.icon ?? (toast.kind === "error" ? "alert" : toast.kind === "success" ? "check" : "trash")} className="toast-icon" />
      <span className="toast-text">{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            onDismiss(toast.id);
            toast.action?.onAction();
          }}
        >
          {toast.action.label}
        </button>
      )}
      {(toast.kind === "error" || toast.sticky) && <IconButton icon="close" label="Dismiss" className="toast-dismiss" onClick={() => onDismiss(toast.id)} />}
    </div>
  );
  return (
    <div className="toasts">
      <div role="status" className="toast-region">
        {toasts.filter((toast) => toast.kind !== "error").map(render)}
      </div>
      <div role="alert" className="toast-region">
        {toasts.filter((toast) => toast.kind === "error").map(render)}
      </div>
    </div>
  );
}
