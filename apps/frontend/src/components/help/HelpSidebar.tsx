import { useState, useEffect, useMemo } from "react";
import { HelpSearchInput } from "./HelpSearchInput";
import { GLOSSARY_ENTRIES } from "@/data/glossary";
import { CONCEPT_ENTRIES } from "@/data/concepts";
import { LeftNavButton } from "@/components/common/LeftNavButton";

interface Props {
  selectedId: string;
  onSelect: (id: string) => void;
}

function useDebounce(value: string, delay: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function HelpSidebar({ selectedId, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query, 150);

  const filteredGlossary = useMemo(() => {
    if (!debouncedQuery) return GLOSSARY_ENTRIES;
    const q = debouncedQuery.toLowerCase();
    return GLOSSARY_ENTRIES.filter(
      (e) =>
        e.term.toLowerCase().includes(q) ||
        e.definition.toLowerCase().includes(q) ||
        e.tag.toLowerCase().includes(q)
    );
  }, [debouncedQuery]);

  const filteredConcepts = useMemo(() => {
    if (!debouncedQuery) return CONCEPT_ENTRIES;
    const q = debouncedQuery.toLowerCase();
    return CONCEPT_ENTRIES.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        e.whyItMatters.toLowerCase().includes(q)
    );
  }, [debouncedQuery]);

  const hasNoResults =
    debouncedQuery && filteredGlossary.length === 0 && filteredConcepts.length === 0;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="p-3 shrink-0">
        <HelpSearchInput value={query} onChange={setQuery} />
      </div>

      <div className="flex-1 overflow-y-auto pb-4">
        {hasNoResults ? (
          <p className="text-xs text-muted-foreground text-center mt-8 px-4">
            No results for &ldquo;{debouncedQuery}&rdquo;
          </p>
        ) : (
          <>
            <nav aria-label="Help topics">
              {filteredGlossary.length > 0 && (
                <section aria-label="Glossary">
                  <p className="px-4 py-1.5 label-section">Glossary</p>
                  {filteredGlossary.map((entry) => (
                    <LeftNavButton
                      key={entry.id}
                      selected={selectedId === entry.id}
                      onClick={() => onSelect(entry.id)}
                    >
                      {entry.term}
                    </LeftNavButton>
                  ))}
                </section>
              )}

              {filteredGlossary.length > 0 && filteredConcepts.length > 0 && (
                <hr className="my-2 border-border" />
              )}

              {filteredConcepts.length > 0 && (
                <section aria-label="Concepts">
                  <p className="px-4 py-1.5 label-section">Concepts</p>
                  {filteredConcepts.map((concept) => (
                    <LeftNavButton
                      key={concept.id}
                      selected={selectedId === concept.id}
                      onClick={() => onSelect(concept.id)}
                    >
                      {concept.title}
                    </LeftNavButton>
                  ))}
                </section>
              )}
            </nav>

            <hr className="my-2 border-border" />

            {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props -- TODO(a11y): section/region role doesn't support aria-disabled; use inert or CSS instead */}
            <section aria-disabled="true">
              <div className="px-4 py-1.5 flex items-center gap-2">
                <span className="label-section">User Manual</span>
                <span className="text-[10px] text-text-tertiary border border-border rounded px-1">
                  Coming soon
                </span>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
