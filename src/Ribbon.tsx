import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
export const Tools = createContext<HTMLElement | null>(null);
export function Ribbon({
  children,
  label,
  disabled = false,
}: {
  children: ReactNode;
  label: string;
  disabled?: boolean;
}) {
  const slot = useContext(Tools);
  return slot
    ? createPortal(
        <fieldset className="toolGroup" disabled={disabled} aria-label={label}>
          <div>{children}</div>
          <small>{label}</small>
        </fieldset>,
        slot,
      )
    : null;
}
