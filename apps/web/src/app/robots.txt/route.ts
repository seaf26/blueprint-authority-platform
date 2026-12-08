import { APP_CONFIG } from "@/config/app-config";

const RULES = `User-Agent: *
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: OAI-SearchBot
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: Claude-SearchBot
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: Amzn-SearchBot
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: GPTBot
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: ClaudeBot
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: Claude-Web
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: anthropic-ai
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: Google-Extended
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: Amazonbot
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: Bytespider
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: CCBot
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

User-Agent: Applebot-Extended
Allow: /
Disallow: /api/
Disallow: /dashboard/
Content-Signal: ai-train=yes, search=yes, ai-input=yes
`;

/** robots.txt with the sitemap pointing at this deployment's own address (NEXT_PUBLIC_SITE_URL). */
export function GET() {
  return new Response(
    `${RULES}

Sitemap: ${APP_CONFIG.siteUrl}/sitemap.xml
`,
    {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    },
  );
}
