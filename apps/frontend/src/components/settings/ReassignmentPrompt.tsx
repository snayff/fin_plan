import { useState, type ReactNode } from "react";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";

interface ReassignmentPromptProps {
  isOpen: boolean;
  /** What is being removed and why its items must move. */
  message: ReactNode;
  destinations: Array<{ id: string; name: string }>;
  /** The picker's placeholder and accessible name. */
  pickerLabel: string;
  confirmText?: string;
  isLoading?: boolean;
  /** The parent closes the prompt (via `isOpen`) once the move succeeds. */
  onConfirm: (destinationId: string) => void;
  onCancel: () => void;
}

/**
 * Asks where to move items before their owner (a subcategory or a household
 * member) is removed. The copy comes from the caller.
 */
export function ReassignmentPrompt({
  isOpen,
  message,
  destinations,
  pickerLabel,
  confirmText = "Confirm",
  isLoading = false,
  onConfirm,
  onCancel,
}: ReassignmentPromptProps) {
  const [selectedId, setSelectedId] = useState<string>("");

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onClose={() => {
        setSelectedId("");
        onCancel();
      }}
      onConfirm={() => onConfirm(selectedId)}
      title="Reassign items"
      message={message}
      confirmText={confirmText}
      confirmDisabled={!selectedId}
      isLoading={isLoading}
      variant="info"
    >
      <div className="py-2">
        <Select value={selectedId} onValueChange={setSelectedId}>
          <SelectTrigger aria-label={pickerLabel}>
            <SelectValue placeholder={pickerLabel} />
          </SelectTrigger>
          <SelectContent>
            {destinations.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </ConfirmDialog>
  );
}

