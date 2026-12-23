import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

/** Pages that should not be indexed say so themselves (noindex), so crawlers must be able to open them. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/"] }, sitemap: `${SITE_URL}/sitemap.xml` };
}
