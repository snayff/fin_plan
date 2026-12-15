import { describe, it, expect, mock, beforeEach } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const reportError = mock((_error: Error, _context?: Record<string, unknown>) => {});
mock.module("@/lib/errorReporter", () => ({ reportError }));

import { ErrorBoundary } from "./ErrorBoundary";

function Boom(): never {
  throw new Error("kaboom");
}

beforeEach(() => {
  reportError.mockClear();
});

describe("ErrorBoundary", () => {
  it("renders the default fallback and reports the error with the label context", () => {
    render(
      <ErrorBoundary label="test-region">
        <Boom />
      </ErrorBoundary>
    );
    expect(screen.getByText(/something went wrong/i)).toBeTruthy();
    expect(reportError).toHaveBeenCalled();
    const [err, context] = reportError.mock.calls[0]!;
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe("kaboom");
    expect(context).toMatchObject({ label: "test-region" });
  });

  it("offers a scoped retry that calls onReset, resets state and re-renders children", async () => {
    // Fail on the first render, succeed on the retry re-render.
    let shouldThrow = true;
    function Flaky() {
      if (shouldThrow) throw new Error("transient");
      return <div>recovered content</div>;
    }
    const onReset = mock(() => (shouldThrow = false));
    render(
      <ErrorBoundary onReset={onReset}>
        <Flaky />
      </ErrorBoundary>
    );
    expect(screen.getByText(/something went wrong/i)).toBeTruthy();
    await userEvent.setup().click(screen.getByRole("button", { name: /try again/i }));
    expect(onReset).toHaveBeenCalled();
    expect(await screen.findByText("recovered content")).toBeTruthy();
  });

  it("renders a custom fallback when provided", () => {
    render(
      <ErrorBoundary fallback={<div>custom fallback</div>}>
        <Boom />
      </ErrorBoundary>
    );
    expect(screen.getByText("custom fallback")).toBeTruthy();
  });
});
