import { useState } from "react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import Modal from "@/components/ui/Modal";
import { useCreateSnapshot } from "@/hooks/useSettings";

interface CreateSnapshotModalProps {
  onClose: () => void;
  onCreated?: (id: string) => void;
}

export function CreateSnapshotModal({ onClose, onCreated }: CreateSnapshotModalProps) {
  const defaultName = format(new Date(), "MMMM yyyy");
  const [name, setName] = useState(defaultName);
  const [duplicateError, setDuplicateError] = useState(false);

  const createSnapshot = useCreateSnapshot();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setDuplicateError(false);
    createSnapshot.mutate(name, {
      onSuccess: (snapshot) => {
        onCreated?.((snapshot as { id: string }).id);
        onClose();
      },
      onError: (err: unknown) => {
        if ((err as { statusCode?: number })?.statusCode === 409) {
          setDuplicateError(true);
        }
      },
    });
  }

  return (
    <Modal isOpen onClose={onClose} title="Save snapshot" className="max-w-sm">
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="space-y-1">
          <label id="snapshot-name-label" className="text-sm font-medium" htmlFor="snapshot-name">
            Name
          </label>
          <input
            id="snapshot-name"
            aria-labelledby="snapshot-name-label"
            className="w-full rounded border px-3 py-1.5 text-sm bg-background focus:outline-none focus:border-primary"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setDuplicateError(false);
            }}
            required
          />
          {duplicateError && (
            <p className="text-xs text-destructive">
              A snapshot with this name already exists — choose a different name.
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={createSnapshot.isPending}>
            {createSnapshot.isPending ? "Saving…" : "Save"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Modal>
  );
}
