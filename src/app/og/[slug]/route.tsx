import { ImageResponse } from 'next/og';
import { TOOLS } from '@/lib/seo/toolsData';

export function generateStaticParams() {
  return Object.keys(TOOLS).map((slug) => ({
    slug: `${slug}.png`,
  }));
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug: rawSlug } = await context.params;
  const slug = rawSlug.replace(/\.png$/i, '');
  const tool = TOOLS[slug];

  const title = tool ? tool.name : 'AnTPDF In-Browser Studio';
  const description = tool
    ? tool.shortDescription
    : 'Zero-server, 100% client-side WebAssembly PDF toolkit.';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px',
          background: 'linear-gradient(135deg, #09090b 0%, #18181b 55%, #1e1b4b 100%)',
          color: '#ffffff',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              padding: '8px 18px',
              borderRadius: '999px',
              background: 'rgba(16, 185, 129, 0.16)',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              color: '#34d399',
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            AnTPDF • Zero-Server Studio
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.08 }}>
            {title}
          </div>
          <div style={{ fontSize: 30, color: '#cbd5e1', lineHeight: 1.35, maxWidth: '980px' }}>
            {description}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 22,
            color: '#94a3b8',
          }}
        >
          <span>100% Client-Side RAM Processing</span>
          <span>antpdf.tanmayshinde.com</span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
    }
  );
}
