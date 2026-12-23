import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

/**
 * Everything may be opened: pages that should not be indexed say so themselves (noindex), and the rating and
 * live lists are drawn from /api, which a crawler has to reach to see them (its answers carry noindex too).
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
