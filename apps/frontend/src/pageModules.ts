/**
 * Every routed page, as a dynamic import. App.tsx wraps each in React.lazy, so
 * every page is its own chunk. `preloadRoute` starts the current URL's page
 * download at start-up, alongside the auth refresh, instead of after it: the
 * router only mounts (and so only asks for the page) once auth has resolved.
 * Calling an importer twice is free — the module is fetched once.
 */
export const pageModules = {
  login: () => import("./pages/auth/LoginPage"),
  register: () => import("./pages/auth/RegisterPage"),
  acceptInvite: () => import("./pages/auth/AcceptInvitePage"),
  forgotPassword: () => import("./pages/auth/ForgotPasswordPage"),
  resetPassword: () => import("./pages/auth/ResetPasswordPage"),
  overview: () => import("./pages/OverviewPage"),
  profileSettings: () => import("./pages/ProfileSettingsPage"),
  householdSettings: () => import("./pages/HouseholdSettingsPage"),
  designRenew: () => import("./pages/DesignRenewPage"),
  welcome: () => import("./pages/WelcomePage"),
  income: () => import("./pages/IncomePage"),
  committed: () => import("./pages/CommittedPage"),
  discretionary: () => import("./pages/DiscretionaryPage"),
  surplus: () => import("./pages/SurplusPage"),
  goals: () => import("./pages/GoalsPage"),
  gifts: () => import("./pages/GiftsPage"),
  help: () => import("./pages/HelpPage"),
  assets: () => import("./pages/AssetsPage"),
  forecast: () => import("./pages/ForecastPage"),
  fullWaterfall: () => import("./pages/FullWaterfallPage"),
} as const;

export type PageName = keyof typeof pageModules;

/** The page a first load of `pathname` will render, if it is a known route. */
export function pageForPath(pathname: string): PageName | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path.startsWith("/accept-invite/")) return "acceptInvite";
  switch (path) {
    // "/" redirects to /overview once signed in (and to /login otherwise).
    case "/":
    case "/overview":
      return "overview";
    case "/login":
      return "login";
    case "/register":
      return "register";
    case "/forgot-password":
      return "forgotPassword";
    case "/reset-password":
      return "resetPassword";
    case "/welcome":
      return "welcome";
    case "/income":
      return "income";
    case "/committed":
      return "committed";
    case "/discretionary":
      return "discretionary";
    case "/surplus":
      return "surplus";
    case "/forecast":
      return "forecast";
    case "/assets":
      return "assets";
    case "/goals":
      return "goals";
    case "/gifts":
      return "gifts";
    case "/help":
      return "help";
    case "/settings":
    case "/settings/profile":
      return "profileSettings";
    case "/settings/household":
      return "householdSettings";
    case "/waterfall":
      return "fullWaterfall";
    default:
      return null;
  }
}

/** Start downloading the page for `pathname`. Errors surface when it renders. */
export function preloadRoute(pathname: string): void {
  const page = pageForPath(pathname);
  if (page) void pageModules[page]().catch(() => undefined);
}
