// Panel states, banners, toasts and dialogs.
import { useState } from "react";
import { PanelState, type PanelQuery } from "@/components/common/PanelState";
import { SkeletonLoader } from "@/components/common/SkeletonLoader";
import { StaleDataBanner } from "@/components/common/StaleDataBanner";
import { GhostedListEmpty } from "@/components/ui/GhostedListEmpty";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import Modal from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { showError, showSuccess } from "@/lib/toast";
import { DocPointer, PatternGroup, PatternSection } from "./PatternSection";
import { PatternExample } from "./PatternExample";

const noop = () => {};

const LOADING: PanelQuery<string[]> = {
  data: undefined,
  isLoading: true,
  isError: false,
  refetch: noop,
};
const FAILED: PanelQuery<string[]> = {
  data: undefined,
  isLoading: false,
  isError: true,
  refetch: noop,
};
const EMPTY: PanelQuery<string[]> = { data: [], isLoading: false, isError: false, refetch: noop };

function DialogDemos() {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" onClick={() => setConfirmOpen(true)}>
        Open ConfirmDialog
      </Button>
      <Button variant="outline" size="sm" onClick={() => setModalOpen(true)}>
        Open Modal
      </Button>
      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => setConfirmOpen(false)}
        title="Remove Jane Smith?"
        message="They lose access to the Smith household immediately."
        confirmText="Remove"
        variant="danger"
      />
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add item"
        description="Form modals use Modal; confirmations use ConfirmDialog."
      >
        <Button size="sm" onClick={() => setModalOpen(false)}>
          Close
        </Button>
      </Modal>
    </div>
  );
}

export function FeedbackRenewPatterns() {
  // Fixed at mount so the banner's "x minutes ago" ages like the real one.
  const [erroredAt] = useState(() => new Date(Date.now() - 3 * 60_000));

  return (
    <PatternGroup title="Feedback">
      <PatternSection id="panel-state" title="PanelState" doc="§ 3.2 Right Panel States">
        <div className="grid grid-cols-3 gap-4">
          <PatternExample label="Loading" className="p-0">
            <PanelState query={LOADING} variant="right" />
          </PatternExample>
          <PatternExample label="Error (Retry refetches)" className="p-0">
            <PanelState query={FAILED} variant="right" errorMessage="Couldn't load this list." />
          </PatternExample>
          <PatternExample label="Empty" className="p-0">
            <PanelState
              query={EMPTY}
              variant="right"
              isEmpty={(items) => items.length === 0}
              empty={
                <GhostedListEmpty
                  ctaHeading="No bills yet"
                  ctaText="Add your first committed bill."
                  onCtaClick={noop}
                />
              }
            />
          </PatternExample>
        </div>
      </PatternSection>

      <PatternSection id="skeleton-loader" title="SkeletonLoader" doc="§ 2 SkeletonLoader">
        <PatternExample
          label='Left-panel variant (PanelState variant "left")'
          className="w-panel p-0"
        >
          <SkeletonLoader variant="left-panel" />
        </PatternExample>
      </PatternSection>

      <PatternSection id="stale-data-banner" title="StaleDataBanner" doc="§ 2 StaleDataBanner">
        <PatternExample label="Sync failed; cached data stays on screen" className="p-0">
          <StaleDataBanner erroredAt={erroredAt} onRetry={noop} />
        </PatternExample>
      </PatternSection>

      <PatternSection id="toast-notifications" title="Toast" doc="§ 2 Toast">
        <PatternExample label="Fires the real toasts (lib/toast) into the bottom-right Toaster">
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => showSuccess("Changes saved")}>
              showSuccess
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => showError("Couldn't save — try again")}
            >
              showError
            </Button>
          </div>
        </PatternExample>
      </PatternSection>

      <PatternSection id="dialogs" title="ConfirmDialog + Modal" doc="§ 2 ConfirmationModal">
        <PatternExample label="Click to open">
          <DialogDemos />
        </PatternExample>
        <DocPointer
          what="other action feedback (copy chips, micro-interactions)"
          doc="design-system.md § 4.7"
        />
      </PatternSection>
    </PatternGroup>
  );
}
