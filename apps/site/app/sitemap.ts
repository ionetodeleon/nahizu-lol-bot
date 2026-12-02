import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return ['', '/privacidad', '/terminos'].map((p) => ({
    url: `${SITE_URL}${p}`,
    lastModified: now,
  }));
}
