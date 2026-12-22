import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";

/**
 * Dynamic sitemap (Phase 5 of the roadmap: "عمل sitemap ديناميكي يشمل كل
 * مصنع معتمد"). Replaces the old static `public/sitemap.xml`, which only
 * ever listed the 4 fixed top-level pages and never changed when a new
 * factory got approved - meaning every approved factory's own page
 * (/directory/$factoryId) was invisible to search engines.
 *
 * Deliberately queries `factory` directly with a raw `status = 'approved'`
 * filter instead of going through `listFactoriesPublic` - this only needs
 * `id` and `updated_at`, not the full nested products/machines/tiers
 * shape that function assembles, and it runs on every crawl, not just a
 * logged-in visitor's page load.
 */
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const sql = await getSql();
        const factories = await sql<{ id: string; updated_at: string }>`
          select id, updated_at from factory where status = 'approved' order by updated_at desc
        `;

        const staticUrls = [
          { loc: "/", changefreq: "weekly", priority: "1.0" },
          { loc: "/directory", changefreq: "daily", priority: "0.9" },
          { loc: "/gallery", changefreq: "weekly", priority: "0.6" },
          { loc: "/consult", changefreq: "monthly", priority: "0.7" },
          { loc: "/privacy", changefreq: "yearly", priority: "0.2" },
        ];

        const base = "https://www.san3fimasr.com";
        const urlXml = (loc: string, extra: string) =>
          `  <url>\n    <loc>${base}${loc}</loc>\n${extra}  </url>`;

        const staticXml = staticUrls
          .map((u) => urlXml(u.loc, `    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n`))
          .join("\n");

        const factoryXml = factories
          .map((f) =>
            urlXml(
              `/directory/${f.id}`,
              `    <lastmod>${new Date(f.updated_at).toISOString().slice(0, 10)}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n`,
            ),
          )
          .join("\n");

        const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${staticXml}\n${factoryXml}\n</urlset>\n`;

        return new Response(body, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            // Crawlers refetch this often; a short cache keeps DB load sane
            // without serving a stale list for long after a new approval.
            "Cache-Control": "public, max-age=600, s-maxage=600",
          },
        });
      },
    },
  },
});
