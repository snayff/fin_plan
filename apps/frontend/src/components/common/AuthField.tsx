import type { ComponentProps, ReactNode } from "react";
import { Input } from "@/components/ui/input";

interface AuthFieldProps extends Omit<ComponentProps<"input">, "id" | "onChange" | "value"> {
  id: string;
  label: ReactNode;
  value: string;
  onValueChange: (value: string) => void;
  /** Rendered under the input, e.g. a password-strength meter. */
  children?: ReactNode;
}

/** A labelled, required text input on the auth pages (sign in, register, reset, invite). */
export function AuthField({ id, label, onValueChange, children, ...inputProps }: AuthFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        {label}
      </label>
      <Input
        id={id}
        required
        onChange={(e) => onValueChange(e.target.value)}
        className="mt-1"
        {...inputProps}
      />
      {children}
    </div>
  );
}
