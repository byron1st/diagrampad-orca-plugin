import { type ButtonHTMLAttributes, type ReactNode } from "react";
import { Icon, type IconName } from "./Icons";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  icon?: IconName;
  /** Shortcut hint shown as a chip after the label. */
  kbd?: string;
};

export function Button({ variant = "secondary", icon, kbd, className, children, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} className={`btn btn-${variant}${className ? ` ${className}` : ""}`} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
      {kbd && <Kbd hidden>{kbd}</Kbd>}
    </button>
  );
}

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  icon: IconName;
  label: string;
};

export function IconButton({ icon, label, className, type = "button", ...rest }: IconButtonProps) {
  return (
    <button type={type} aria-label={label} className={`icon-btn icon-btn-32${className ? ` ${className}` : ""}`} {...rest}>
      <Icon name={icon} />
    </button>
  );
}

/** A shortcut hint chip. `hidden` keeps it out of the accessible name of its button. */
export function Kbd({ children, hidden }: { children: ReactNode; hidden?: boolean }) {
  return (
    <kbd className="kbd" aria-hidden={hidden || undefined}>
      {children}
    </kbd>
  );
}

export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={`chip${className ? ` ${className}` : ""}`}>{children}</span>;
}

type TooltipProps = { content: ReactNode; children: ReactNode; placement?: "right" | "bottom" };

/** Shows a dark pill on hover or keyboard focus of the wrapped control. */
export function Tooltip({ content, children, placement = "right" }: TooltipProps) {
  return (
    <span className={`tooltip-wrap tooltip-${placement}`}>
      {children}
      <span role="tooltip" className="tooltip">
        {content}
      </span>
    </span>
  );
}

export function Spinner({ size = 12 }: { size?: number }) {
  return <Icon name="spinner" size={size} className="spinner" />;
}
