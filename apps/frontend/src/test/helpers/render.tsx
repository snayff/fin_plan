import {
  render,
  renderHook,
  type RenderOptions,
  type RenderResult,
  type RenderHookResult,
} from "@testing-library/react";
import { createQueryClient } from "@/lib/queryClient";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";

/** A QueryClient for tests: no retries, no cache kept between renders. */
export function createTestQueryClient() {
  return createQueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

export interface WrapperOptions {
  initialEntries?: string[];
  queryClient?: QueryClient;
  /** Wrap in a MemoryRouter (default true). */
  router?: boolean;
}

/** Providers wrapper (QueryClient + MemoryRouter) for render/renderHook. */
export function createWrapper({
  initialEntries = ["/"],
  queryClient,
  router = true,
}: WrapperOptions = {}) {
  const client = queryClient ?? createTestQueryClient();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        {router ? (
          <MemoryRouter initialEntries={initialEntries}>{children}</MemoryRouter>
        ) : (
          children
        )}
      </QueryClientProvider>
    );
  };
}

export function renderWithProviders(
  ui: ReactNode,
  options?: WrapperOptions & Omit<RenderOptions, "wrapper">
): RenderResult & { queryClient: QueryClient } {
  const { initialEntries, queryClient: given, router, ...renderOptions } = options || {};
  const queryClient = given ?? createTestQueryClient();
  const result = render(ui, {
    wrapper: createWrapper({ initialEntries, queryClient, router }),
    ...renderOptions,
  });
  return { ...result, queryClient };
}

/** renderHook inside the app providers; also returns the QueryClient used. */
export function renderHookWithProviders<Result, Props>(
  hook: (props: Props) => Result,
  options?: WrapperOptions & { initialProps?: Props }
): RenderHookResult<Result, Props> & { queryClient: QueryClient } {
  const { initialEntries, queryClient: given, router, initialProps } = options || {};
  const queryClient = given ?? createTestQueryClient();
  const result = renderHook(hook, {
    wrapper: createWrapper({ initialEntries, queryClient, router }),
    initialProps,
  });
  return { ...result, queryClient };
}
