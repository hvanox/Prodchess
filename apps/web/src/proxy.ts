import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

export const config = {
  // Everything except the Go-proxied /api and /ws, Next internals and files with an extension.
  matcher: ["/((?!(?:api|ws|_next|_vercel)(?:/|$)|.*\\..*).*)"],
};
