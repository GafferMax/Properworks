import type { APIRoute } from "astro";
import { SITE } from "../content/properworks";

export const GET: APIRoute = () => {
  const routes = Object.values(SITE.routes);
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...routes.map(
      (route) =>
        `  <url><loc>${new URL(route, SITE.canonicalOrigin).toString()}</loc></url>`,
    ),
    "</urlset>",
    "",
  ].join("\n");

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
    },
  });
};
