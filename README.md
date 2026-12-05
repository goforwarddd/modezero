# Mode Zero

The website of Mode Zero (modezero.nl): Afterworkz, Invite and teaching by Avi.
Built by Forwarddd.

## What it is

- **Home**: the "Kizomba made me do it" handwriting writes itself in the dark, then one chapter per mode, each in its own light. The legacy playlists (the weekly series that ended with volume 405) as a player in the site's own look (cover, play button, tracks), and a small pile of prints from the years before under a "10" whose zero is the Ø.
- **/afterworkz/**: the Tuesday social. The coming Tuesday is worked out by itself.
- **/invite/**: the party. The next edition is a folded invitation card that opens as you scroll to it; its date, tickets and shop link come live from CM.com.
- **/teaching/**: Avi and Douceur, a booking form, and the waiting list for the online course.
- **/code-of-conduct/**, **/privacy/**, **/terms/**.

Astro on a Cloudflare Worker. No database is needed to run it; Supabase and Resend are switched on by adding their keys.

## Run it

```
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

With `CM_MOCK=1` in `.dev.vars` the Invite page shows one sample edition, so the ticket block can be seen without a CM.com token. That sample never shows on the live site.

With `MEMBERS_MOCK=1` the login works without a database: accounts live in memory and the six digits show on the login page and in the log instead of being emailed. It only works on `127.0.0.1` or `localhost` (`npx wrangler dev --var MEMBERS_MOCK:1` after a build, or `.dev.vars` with `npm run dev`).

`npm run build` makes the site, `npm run check` checks the types.

## Change the content

| What | Where |
| --- | --- |
| Emails, social links, menu | `src/data/site.ts` |
| Afterworkz venue, times, entry, a special or cancelled Tuesday, which photos | `src/data/afterworkz.ts` |
| Invite: past editions, film clips, an edition typed in by hand | `src/data/invite.ts` |
| Avi's story, booking options, course lessons and prices | `src/data/teaching.ts` |
| Playlists | `src/data/playlists.ts` (newest on top; `python3 tools/playlists.py <address> <volume>` reads the tracks and the cover of a new volume) |
| The light of each mode, and the colour the Ø takes in it | `src/data/lights.ts` |
| Page text | the page itself in `src/pages/` |

Empty values stay off the page. The Afterworkz venue, times and entry are still empty on purpose: fill them in once Reza confirms them.

### Photos and film

Originals live in `media-src/`. Drop a photo in the matching folder, then run:

```
npm run media
```

That makes the web sizes in `public/media/` and updates `src/data/media.json`. A new Invite edition is a new folder `media-src/invite/<year-month>/` plus one line in `src/data/invite.ts`.

Film clips are plain files in `public/video/` (9:16, short, no sound) with a still of the same number in `media-src/posters/`.

`tools/prep_media.py` is how the first selection was cut from the folder Mode Zero delivered, and `tools/og.py` makes the picture for shared links (`public/og.jpg`). Neither is needed day to day.

The Ø in the bar is a drawing, not a picture: `tools/symbol.py` traced it from Mode Zero's own `Mode_Zero-Symbol.png` into `src/data/symbol.json` (what the site draws, with the sixteen strokes that come and go) and `src/assets/mode-zero-symbol.svg` (the same symbol as one plain vector file, in full detail, for use anywhere else). It takes its colour from `--symbol`, set per light in `src/data/lights.ts`.

## Settings

Plain settings are in `wrangler.jsonc`. Secrets go in Cloudflare (Worker → Settings → Variables and secrets), never in this repo.

| Name | Kind | What for |
| --- | --- | --- |
| `CM_PRODUCT_TOKEN` | secret | CM.com ticketing API. Without it Invite shows "next edition to be announced". |
| `CM_PRICE_UNIT` | variable | `euros` or `cents`: how the CM.com account gives prices. Prices stay hidden until it is set. |
| `CM_SHOP_EMBED` | variable | `1` opens the shop in a window on the page instead of a new tab. Test with a real shop first. |
| `CM_WEBHOOK_KEY` | secret | A long random word. Makes the webhook below work. |
| `RESEND_API_KEY` | secret | Sends the booking and waiting-list emails. |
| `SUPABASE_URL` | variable | Keeps booking requests and the waiting list in a database, and is needed for member accounts (the login). |
| `SUPABASE_SECRET_KEY` | secret | Optional, goes with `SUPABASE_URL`. |

### CM.com

1. Put the product token of the Mode Zero account in `CM_PRODUCT_TOKEN`.
2. Open `/invite/`. An event whose name contains "Invite" shows as the next edition; one with "Afterwork" shows on the Afterworkz page.
3. Compare one price on the page's source with the shop, then set `CM_PRICE_UNIT` to `euros` or `cents`.
4. In the CM.com dashboard add a webhook for `order.completed`, `order.canceled` and `customer_product.canceled` to
   `https://modezero.nl/api/cm-webhook/?key=<CM_WEBHOOK_KEY>`. It makes sold-out and last-tickets labels update at once; without it they update within five minutes.

### Email

Verify `modezero.nl` in Resend so mail can be sent from `website@modezero.nl`. Booking requests go to `bookings@modezero.nl`, the waiting list to `info@modezero.nl` (both in `wrangler.jsonc`).

### Database (optional)

Create a Supabase project for Mode Zero, run `supabase/migrations/`, and add `SUPABASE_URL` and `SUPABASE_SECRET_KEY`. Requests are then saved as well as emailed. The same step opens the accounts: the person icon in the bar leads to `/login/` (an email address, then six digits by email, sent through Resend; a first sign-in makes the account) and on to `/account/`. Until the database is connected the login page says that accounts are not open yet. How it works is at the top of `src/lib/members.ts`: codes last 10 minutes and five tries, sessions 30 days, and only fingerprints of codes and sessions are stored. `RESEND_API_KEY` must be set too, or no code can be sent.

## Go live

1. In Mode Zero's Cloudflare account: Workers → Create → Import a repository → this repo. Build command `npm run build`, deploy command `npx wrangler deploy`.
2. Add the secrets and variables above.
3. Check the site on the `workers.dev` address.
4. Add `modezero.nl` as a custom domain of the Worker, and add a redirect rule from `www.modezero.nl` to `modezero.nl`.
5. Old addresses (`/artists/`, `/cod/`, `/cookie-policy/` and more) already redirect: see `astro.config.mjs` and `src/middleware.ts`.

Every push to `main` deploys.

## Before launch

- Reza: Afterworkz venue, times and entry; the next Invite date; a look at all page text (it is a first draft).
- Avi: his own words about Douceur, and the course name.
- Read `/privacy/` and add the company details; confirm `public/tac.pdf` is still the current terms.
- Try the playlist player on an iPhone.

## Credits

- Event photos: RH-Fotografie. Portraits of Avi: Michel Klink Fotografie.
- The invitation card on /invite/ is our own code. Two components on 21st.dev were the reference for how it behaves:
  "Premium Embossed Wedding Invitation with Vellum Reveal" by cathedral (a readable invitation under a cover that lifts,
  `21st.dev/r/cathedral/premium-embossed-wedding-invitation-with-vellum-reveal`) and "Ticket Card" by ham7a311
  (a ticket with a perforated stub, `21st.dev/r/ham7a311/ticket-card`).
