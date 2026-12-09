// Shared primitives: avatars, buttons and inputs.
import { EntityAvatar } from "@/components/common/EntityAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DocPointer, PatternGroup, PatternSection } from "./PatternSection";
import { PatternExample } from "./PatternExample";

const BUTTON_VARIANTS = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
] as const;
const AVATAR_SIZES = ["lg", "md", "sm"] as const;
const AVATAR_NAMES = ["Jane Smith", "Smith household", "Example Bank", "Energy Co"];

export function ComponentRenewPatterns() {
  return (
    <PatternGroup title="Components">
      <PatternSection id="entity-avatar" title="EntityAvatar" doc="§ 2 EntityAvatar">
        <PatternExample label="Initials fallback; colour derived from the name">
          <div className="flex items-end gap-6">
            {AVATAR_SIZES.map((size) => (
              <div key={size} className="flex flex-col items-center gap-1">
                <EntityAvatar name="Jane Smith" size={size} />
                <span className="font-numeric text-3xs text-text-tertiary">{size}</span>
              </div>
            ))}
            {AVATAR_NAMES.slice(1).map((name) => (
              <div key={name} className="flex flex-col items-center gap-1">
                <EntityAvatar name={name} />
                <span className="text-3xs text-text-tertiary">{name}</span>
              </div>
            ))}
          </div>
        </PatternExample>
      </PatternSection>

      <PatternSection id="button" title="Button" doc="§ 1.5 Interactive States">
        <PatternExample label="Variants (size sm below)">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {BUTTON_VARIANTS.map((variant) => (
                <Button key={variant} variant={variant}>
                  {variant}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {BUTTON_VARIANTS.map((variant) => (
                <Button key={variant} variant={variant} size="sm">
                  {variant}
                </Button>
              ))}
              <Button size="sm" disabled>
                disabled
              </Button>
            </div>
          </div>
        </PatternExample>
      </PatternSection>

      <PatternSection id="input-states" title="Input" doc="§ 2 FormInput">
        <PatternExample label="Label + Input: filled, empty, disabled">
          <div className="grid max-w-xl grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="showcase-name">Name</Label>
              <Input id="showcase-name" defaultValue="Council tax" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="showcase-amount">Amount</Label>
              <Input id="showcase-amount" inputMode="decimal" placeholder="0.00" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="showcase-locked">Locked</Label>
              <Input id="showcase-locked" defaultValue="£180" disabled />
            </div>
          </div>
        </PatternExample>
        <DocPointer
          what="error / warning field states, progressive disclosure and the inline edit transform (patterns, not standalone components)"
          doc="design-system.md § 2 FormInput, § 4.10, § 4.11"
        />
      </PatternSection>
    </PatternGroup>
  );
}
