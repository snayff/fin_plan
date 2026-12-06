// Lighthouse CI config for the unauthenticated /login page.
//
// lighthouserc.json runs lhci-login.cjs before collection, which signs in, so a
// /login URL in that run is redirected to /overview and never measures the login
// page itself. This config reuses the same settings and budgets, collects /login
// only, and drops the login script so the page is audited signed out.

const base = require("./lighthouserc.json");

const { puppeteerScript: _puppeteerScript, ...collect } = base.ci.collect;

module.exports = {
  ci: {
    ...base.ci,
    collect: {
      ...collect,
      url: ["http://127.0.0.1:3000/login"],
    },
    upload: {
      ...base.ci.upload,
      outputDir: ".lighthouseci/login",
    },
  },
};
