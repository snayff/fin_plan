import { describe, it, expect, mock, beforeEach, afterEach } from "bun:test";
import {
  reportError,
  installGlobalErrorHandlers,
  setErrorSink,
  resetErrorSink,
  type ErrorSink,
} from "./errorReporter";

let sink: ReturnType<typeof mock<ErrorSink>>;

beforeEach(() => {
  sink = mock<ErrorSink>(() => {});
  setErrorSink(sink);
});

afterEach(() => {
  resetErrorSink();
});

/** The first error the sink received. */
const firstReported = () => sink.mock.calls[0]![0];

describe("reportError", () => {
  it("forwards the error and context to the registered sink", () => {
    const err = new Error("boom");
    reportError(err, { source: "unit-test" });

    expect(sink).toHaveBeenCalledTimes(1);
    const [reported, context] = sink.mock.calls[0]!;
    expect(reported).toBe(err);
    expect(context).toEqual({ source: "unit-test" });
  });

  it("normalises a non-Error value into an Error before forwarding", () => {
    reportError("just a string");

    expect(sink).toHaveBeenCalledTimes(1);
    expect(firstReported()).toBeInstanceOf(Error);
    expect(firstReported().message).toContain("just a string");
  });

  it("does not throw when no sink is registered", () => {
    resetErrorSink();
    expect(() => reportError(new Error("no sink"))).not.toThrow();
  });
});

describe("installGlobalErrorHandlers", () => {
  let addSpy: ReturnType<typeof mock>;
  let originalAdd: typeof window.addEventListener;

  beforeEach(() => {
    originalAdd = window.addEventListener.bind(window);
    addSpy = mock((...args: unknown[]) => (originalAdd as (...a: unknown[]) => void)(...args));
    window.addEventListener = addSpy as unknown as typeof window.addEventListener;
  });

  afterEach(() => {
    window.addEventListener = originalAdd;
  });

  it("registers window 'error' and 'unhandledrejection' listeners", () => {
    const cleanup = installGlobalErrorHandlers();
    const events = addSpy.mock.calls.map((c) => (c as unknown[])[0]);
    expect(events).toContain("error");
    expect(events).toContain("unhandledrejection");
    cleanup();
  });

  it("forwards a global 'error' event to reportError", () => {
    const cleanup = installGlobalErrorHandlers();

    const err = new Error("global boom");
    window.dispatchEvent(new ErrorEvent("error", { error: err, message: "global boom" }));

    expect(sink).toHaveBeenCalled();
    expect(firstReported().message).toContain("global boom");
    cleanup();
  });

  it("forwards an unhandledrejection to reportError", () => {
    const cleanup = installGlobalErrorHandlers();

    const reason = new Error("rejected boom");
    const event = new Event("unhandledrejection") as Event & { reason?: unknown };
    event.reason = reason;
    window.dispatchEvent(event);

    expect(sink).toHaveBeenCalled();
    expect(firstReported().message).toContain("rejected boom");
    cleanup();
  });
});
