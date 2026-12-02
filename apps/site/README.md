# Sitio público de Nahizu Sensei

Next 15 + Tailwind 4, **exportación estática** (`out/`): sin servidor ni cookies. Páginas: `/`, `/privacidad`, `/terminos`.

```bash
pnpm site:dev      # http://localhost:3100
pnpm site:build    # genera apps/site/out
pnpm site:shots    # recaptura las imágenes con el simulador (requiere pnpm dev:mock)
```

## Publicar en Vercel

1. En Vercel: **Add New → Project**, importá `ionetodeleon/nahizu-lol-bot`.
2. **Root Directory** = `apps/site`. El `vercel.json` fija `framework: null` (preset «Other»), `buildCommand: pnpm build` y `outputDirectory: out`: con el preset Next.js, Vercel busca `routes-manifest.json` dentro de `out` y un export estático no lo genera («routes-manifest.json couldn't be found»). Si en Settings → Build and Deployment hay un Output Directory propio, dejalo apagado o en `out`.
3. Variable opcional `NEXT_PUBLIC_SITE_URL` con la URL final (para Open Graph, sitemap y canonical). Por defecto `https://nahizu-lol-bot-landing.vercel.app`.
4. Deploy. Si el nombre `nahizu-sensei` está tomado, usá otro y poné esa URL en `NEXT_PUBLIC_SITE_URL` y en `apps/web/lib/links.ts`.

## Qué tocar

- Contacto, Discord y el botón «invitación»: `lib/site.ts` (`DISCORD_INVITE_URL` cuando exista un servidor).
- Textos legales: `app/privacidad/page.tsx` y `app/terminos/page.tsx` (actualizá `LAST_UPDATED`).
- Imágenes: `public/shots/*.webp` salen de `scripts/site-shots.cjs` con los íconos reales de Data Dragon; `public/og.png` es la imagen de Open Graph (1200×630).
