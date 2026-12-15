# Mode Zero

The website of Mode Zero (modezero.nl): Afterworkz, Invite and teaching by Avi.
Built by Forwarddd.

## What it is

- **Home**: the "Kizomba made me do it" handwriting writes itself in the dark, then one chapter per mode, each in its own light. The legacy playlists (the weekly series that ended with volume 405) as a player in the site's own look (cover, play button, tracks), and a small pile of prints from the years before under a "10" whose zero is the Ø.
- **/afterworkz/**: the Tuesday social. It shows the next night the crew picked in the admin, or the coming Tuesday while they picked none.
- **/invite/**: the party. The next edition is a folded invitation card that opens as you scroll to it; its date, tickets and shop link come live from CM.com.
- **/tickets/**: every coming night that has tickets at CM.com, with its ticket types, prices and what is left, and a button to that night's CM.com shop. The "Tickets" button in the bar leads here.
- **/teaching/**: Avi and Douceur, a booking form, and the waiting list for the online course.
- **/login/** and **/account/**: an email address and six digits, then the member's dashboard: a Dashboard tab with a few cards that sum it up, the lessons, an inbox, the subscription and the settings. See "The member dashboard" below.
- **/admin/**: the crew's side. Agenda, members, the inbox, emails, sales, who may come in, and settings. See "The admin" below.
- **/code-of-conduct/**, **/privacy/**, **/terms/**.

Astro on a Cloudflare Worker. No database is needed to run it; Supabase and Resend are switched on by adding their keys.

## Run it

```
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

With `CM_MOCK=1` in `.dev.vars` the Invite page shows one sample edition, so the ticket block can be seen without a CM.com token. That sample never shows on the live site.

The banner on the invitation (Invite page) is the header picture uploaded in the design of the edition's shop at CM.com (the one for a computer screen). CM.com's API does not give it, so the site reads the shop's public page: the wide header picture across its top (or, without one, the picture the page names for sharing), and serves it from `/api/cm-banner/`. No picture there, no banner on the card. A new picture shows within about five minutes.

With `MEMBERS_MOCK=1` the login works without a database: accounts live in memory and the six digits show on the login page and in the log instead of being emailed. It only works on `127.0.0.1` or `localhost` (`npx wrangler dev --var MEMBERS_MOCK:1` after a build, or `.dev.vars` with `npm run dev`). The admin works the same way then: its nights, settings, crew and email log live in memory, and no email is really sent.

`npm run build` makes the site, `npm run check` checks the types.

## Change the content

| What | Where |
| --- | --- |
| Emails, social links, menu | `src/data/site.ts` |
| Afterworkz venue, times, entry, a special or cancelled Tuesday, which photos slide past | `src/data/afterworkz.ts` |
| Invite: which photos slide past, an edition typed in by hand | `src/data/invite.ts` |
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

That makes the web sizes in `public/media/` and updates `src/data/media.json`.

The Invite and Afterworkz pages show their photos in rows set at an angle that drift sideways by themselves, slowly and without end, every other row the other way (`src/components/Reel.astro`, the movement is under "The reels" in `src/scripts/site.ts`). They keep moving under the mouse, and wait while a photo has the keyboard focus, while the viewer is open and after a press on the small pause button; someone who asked their device for less motion gets flat rows that stand still and scroll by hand. Which photos, and in which row, is the `best` list in `src/data/invite.ts` and `src/data/afterworkz.ts`; Na Brasa has its own short list in `afterworkz.ts`. A new Invite edition is a new folder `media-src/invite/<year-month>/`, then swap its best photos into that list. A row can hold as many photos as you like. The angle is `--tilt` and the height of a row `--row` on `.reel` in `src/styles/global.css`; the pace is one number in the script. The folders hold more photos than the pages show, ready to swap in.

Film clips are plain files in `public/video/` (9:16, short, no sound) with a still of the same number in `media-src/posters/`. The home page plays two of them in its Invite chapter.

`tools/prep_media.py` is how the first selection was cut from the folder Mode Zero delivered, and `tools/og.py` makes the picture for shared links (`public/og.jpg`). Neither is needed day to day.

The Ø in the bar is a drawing, not a picture: `tools/symbol.py` traced it from Mode Zero's own `Mode_Zero-Symbol.png` into `src/data/symbol.json` (what the site draws, with the sixteen strokes that come and go) and `src/assets/mode-zero-symbol.svg` (the same symbol as one plain vector file, in full detail, for use anywhere else). It takes its colour from `--symbol`, set per light in `src/data/lights.ts`.

The icon next to the site's name in a browser tab is that same Ø, chalk on a black tile. `python3 tools/favicon.py` makes the four files from `src/assets/mode-zero-symbol.svg`: `public/favicon.svg`, `favicon-32.png` and `favicon.ico` carry the Ø as one solid shape (at tab size the scribble turns to gray dust), `apple-touch-icon.png` for a phone's home screen carries the scribbled Ø itself. Browsers hold on to a tab icon for a long time, so after a change raise the number behind `?v=` on the three icon links in `src/layouts/Base.astro`.

### Speed: what a page waits for

A page is made per visit, so it is as fast as the slowest thing it has to ask for. Three things keep
that short:

- **Kept copies** (`src/lib/kept.ts`). CM.com's events and tickets and YouTube's list of films are
  kept: a page answers with the copy, and when the copy is past its time (five minutes for tickets,
  half an hour for films) a new one is made behind the scenes for the next visitor. The copy is in
  the Worker's memory and in the database (table `settings`, keys `kept:cm:events` and
  `kept:yt:films:<playlist>`), because the Worker runs as many short-lived instances that share no
  memory. CM.com's webhook and "Read again" in the admin (Tickets) make a new copy at once. While
  CM.com or YouTube is down the old copy stays and nobody waits; a visitor only ever waits for
  CM.com when there is no copy yet or the copy is older than six hours.
- **The Worker runs next to the database** (`placement` in `wrangler.jsonc`: `aws:eu-west-2`,
  London, where the Supabase project is). A question to the database is then a few milliseconds.
  The answer's `cf-placement` header says where it ran (`remote-LHR`).
- **Asking at once.** Home and Afterworkz ask for everything they need together, not one after the other.

To see where time goes: every answer has a `Server-Timing` header (the browser's developer tools
show it under Network, Timing) with what the page waited for: `db` (the database), `cm`, `yt`,
`cm-copy` (answered from the kept copy), `cm-copy-renewing` (answered from the copy, new one on
its way) and `app` (all the Worker's work). Only durations and counts.

Cloudflare's own cache (`caches.default`, still used inside `src/lib/cm.ts`) does nothing on the
`workers.dev` address; it starts to help once modezero.nl points to the Worker.

### The admin's menu

Every page of the admin stands in the same frame: the menu on the left (a row along the bottom on a
phone), the page next to it. `/admin/` holds most parts as tabs; Photos and Shop are pages of their
own and keep the same menu, with their own place marked. The menu is `src/components/AdminSide.astro`,
the list of parts `ADMIN_TABS` in `src/lib/admin.ts`, the bar on top on a phone
`src/components/AdminTop.astro`.

### The lettering gives way to the mouse

On Home every letter of "Kizomba made me do it" is its own shape. A mouse that moves across the
lettering takes the letters near it along a little, the way it is going, and they swing back by
themselves. It only happens with a mouse, once the lettering has been written, and not for someone
who asked for less motion. The four numbers at the top of "The lettering gives way to the mouse" in
`src/scripts/site.ts` set how far the mouse reaches, how hard it pushes, the furthest a letter goes
and how much it leans. `python3 tools/hand_letters.py` cuts the outline in `src/data/hand.json` into
the letters (run it again if the outline is ever replaced).

### What moves with the scroll on Teaching

The Teaching page moves with the scroll, and everything on it comes "into focus" out of a soft blur,
the way Douceur itself is described. An element says what it does with `data-flow`:

- `hero`: the top of the page. The words lift and thin out while the portrait comes a little closer.
- `focus`: a heading or a line comes into focus as it enters the screen, then it is left alone.
- `read`: the words of a paragraph light up one after the other while you read down (the script
  wraps each word in a span, the French words keep their italics).
- `pass`: the row of demo films. Every other film drifts the other way while the row passes.

`src/scripts/site.ts` ("What moves with the scroll") measures where each of them is and writes one
number, `--f`, on it per frame; the styles ("Teaching: into focus" in `src/styles/global.css`) do the
rest. When the page opens, the name, the line, the words and the buttons come into focus one after
the other (plain CSS). For someone who asked for less motion none of it runs, and without the script
nothing is hidden. To give another page the same, put the same `data-flow` on its elements.

## Settings

Plain settings are in `wrangler.jsonc`. Secrets go in Cloudflare (Worker → Settings → Variables and secrets), never in this repo.

| Name | Kind | What for |
| --- | --- | --- |
| `CM_PRODUCT_TOKEN` | secret | CM.com ticketing API. Without it Invite shows "next edition to be announced". |
| `CM_PRICE_UNIT` | variable | Optional: `euros` or `cents`, how the CM.com account gives prices. The same choice is in the admin under Tickets, and that one goes first. Prices stay hidden until one of the two is set. |
| `CM_SHOP_EMBED` | variable (in `wrangler.jsonc`) | `1` opens CM.com's shop in a window on the page (Invite, Tickets, Afterworkz) instead of a new tab. It is CM.com's own embed: the shop address in a frame. Do one real order through the window before the site goes public. |
| `CM_WEBHOOK_KEY` | secret | A long random word. Makes the webhook below work. |
| `RESEND_API_KEY` | secret | Sends the booking and waiting-list emails. |
| `SUPABASE_URL` | variable | Keeps booking requests and the waiting list in a database, and is needed for member accounts (the login). |
| `SUPABASE_SECRET_KEY` | secret | Optional, goes with `SUPABASE_URL`. |
| `STRIPE_SECRET_KEY` | secret | Stripe's secret key. Opens paying for the course and the Sales tab in the admin. A test key (`sk_test_…`) takes test cards only. |
| `STRIPE_WEBHOOK_SECRET` | secret | The signing secret of the webhook in Stripe (`whsec_…`), see "Stripe" below. |
| `STRIPE_TEST_KEY` | secret | Only for the demo ("Go in"): a Stripe secret key from test mode (`sk_test_…`). With it the demo's "Get access" opens Stripe's own payment page in test mode: the same page a member gets, where only Stripe's test cards work and nothing is charged. A live key is refused here. Without it the demo shows its own short stand-in for that page. |
| `OWNER_EMAIL` | variable | Who is always an owner in `/admin/` (in `wrangler.jsonc`; several addresses with a comma between them). |

### CM.com

1. Put the product token of the Mode Zero account in `CM_PRODUCT_TOKEN`.
2. Open `/invite/`. An event whose name contains "Invite" shows as the next edition; one with "Afterwork" shows on the Afterworkz page.
3. In the admin, open Tickets: it says whether CM.com answers, lists the coming and past events, and under Prices you say once whether a price is in euros or in cents (it shows one real price both ways).
4. In the CM.com dashboard add a webhook for `order.completed`, `order.canceled` and `customer_product.canceled` to
   `https://modezero.nl/api/cm-webhook/?key=<CM_WEBHOOK_KEY>`. It makes sold-out and last-tickets labels update at once; without it they update within five minutes.

### Email

Verify `modezero.nl` in Resend so mail can be sent from `website@modezero.nl`. Booking requests go to `bookings@modezero.nl`, the waiting list to `info@modezero.nl` (both in `wrangler.jsonc`).

### Google Analytics and the card about cookies

Nothing is counted until three things are true: a measurement ID is set, the visitor has JavaScript, and the visitor said yes.

| Setting (in Cloudflare) | What it is | What it switches on |
| --- | --- | --- |
| `GA_MEASUREMENT_ID` | The measurement ID of the GA4 property, like `G-AB12CD34EF`. A plain variable. | The card about cookies on every page, and counting for visitors who say yes |
| `GA_PROPERTY_ID` | The property ID, only digits (Google Analytics: Admin, Property details). A plain variable. | Reading the numbers in the admin |
| `GA_SERVICE_ACCOUNT` | The whole JSON key file of a Google Cloud service account. A secret. | The same |

- **The card** (`src/components/Consent.astro`, `src/scripts/consent.ts`): a small black card in the corner, not a wall. "No thanks" and "Yes, fine" are the same button and take one click each. Until a yes nothing is loaded from Google and none of its cookies are set. The answer is kept in the browser for half a year; "Cookies" in the footer, on the privacy page and under Settings in the dashboard opens the card again, and a no after a yes switches the counting off and removes Google's cookies. On the home page the card waits for the opening to finish.
- **What is sent**: page views and what GA4 measures by itself. The advertising features are off. On the dashboard and the login page the address goes without what follows the "?". The admin is never counted.
- **The privacy page** says by itself which of the two is true: no tracking at all (no measurement ID), or counting after a yes.
- **In the admin, Analytics** (`src/lib/ga.ts`): visitors, visits, page views and how many stayed to look around, over 7, 28 or 90 days and against the same number of days before; visitors per day; the most read pages; where visits came from; phone or computer. It says what is missing or wrong, with the steps. To let the site read: in Google Cloud make a project, switch on the "Google Analytics Data API", make a service account with a JSON key, and add the address of that service account to the GA4 property as a Viewer. What Google answers is kept for ten minutes.
- On your own machine `GA_TEST_BASE` can point at a stand-in for Google (it is only listened to on localhost).

### Database (optional)

Create a Supabase project for Mode Zero, run `supabase/migrations/`, and add `SUPABASE_URL` and `SUPABASE_SECRET_KEY`. Requests are then saved as well as emailed. The same step opens the accounts: the person icon in the bar leads to `/login/` (an email address, then six digits by email, sent through Resend; a first sign-in makes the account) and on to `/account/`. Until the database is connected the login page says that accounts are not open yet. How it works is at the top of `src/lib/members.ts`: codes last 10 minutes and five guesses, sessions 30 days, and only fingerprints of codes and sessions are stored. `RESEND_API_KEY` must be set too, or no code can be sent.

### Stripe

Members pay for the course through Stripe: an amount to start and then an amount every month (`once`, `monthly` and `monthlyStarts` in `src/data/teaching.ts`). They pay on Stripe's own page, so no card details ever pass through this site.

To switch it on, in the Stripe account of Mode Zero:

1. Payment methods: cards, iDEAL and "iDEAL recurring payments" (the monthly amount is then collected by direct debit).
2. Make a secret key and put it in Cloudflare as `STRIPE_SECRET_KEY`.
3. Workbench, Webhooks, add a destination: your own account, payload format Snapshot, endpoint `https://<the site>/api/stripe-webhook/`, with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed` and `charge.refunded`. Put its signing secret in Cloudflare as `STRIPE_WEBHOOK_SECRET`.
4. For the "Transfer to bank" button in the admin: set the payout schedule to manual. On an automatic schedule Stripe sends the money by itself and the admin says so.

Do this in a sandbox first (the key then starts with `sk_test_`) and pay with Stripe's test cards. A test payment never opens the real course: every line the site keeps knows whether it was test or live. The webhook belongs to the same place as the key, and its address changes when the site moves to modezero.nl.

What the site does by itself: it makes the product "Douceur by Avi" and its two prices at Stripe from the amounts in the data file (a changed amount makes a new price; people who already pay keep theirs), makes each member a customer there, and sets up Stripe's page for customers (change a card, invoices, stop at the end of the month). When a first payment comes in the member's dashboard opens, they get the "You are in" email and the crew gets a note; a monthly payment that fails sends the member a reminder once. All three emails are in the admin under Emails.

Owners see a Sales tab in the admin: what is ready for the bank, what is still on its way in and how many members have access. Under "Coming in" a chart shows the monthly payments Stripe collects by itself in the coming month, day by day, with who pays when; a payment that failed and is being tried again is named apart. Under "Came in" one chart shows each month split into start amounts, monthly amounts and what was given back, and one shows how many members paid. Every chart can also be opened as a table. Below that: every payment with a link to its invoice, and what went to the bank.

Payments come in by themselves: Stripe calls the webhook the moment one is paid, and the site reads it from Stripe and keeps it. The balance figures are read from Stripe each time the tab is opened. "Read again from Stripe" is a safety net for a missed webhook: it fetches the latest hundred paid invoices and adds what is missing. The charts are drawn by `src/scripts/charts.ts`.

The code is `src/lib/pay.ts` (how it goes is written at its top), `src/lib/stripe.ts` and `src/pages/api/stripe-webhook.ts`; the tables are in `supabase/migrations/…_modezero_payments.sql`. With `STRIPE_MOCK=1` (next to `MEMBERS_MOCK=1`, only on your own machine) a stand-in answers in Stripe's place, with a page where you press Pay.

### The member dashboard

`/account/` is one page with a menu: who you are on top, then Dashboard, Lessons, Inbox and Subscription, and Settings and Log out at the bottom. On a phone the four parts sit along the bottom like an app, and the picture on top leads to Settings.

Without paid access the Dashboard, the Lessons and the Inbox are closed: each shows a lock in the menu and leads to Subscription, which is where a new member lands and where they pay. Settings is open to everyone. After paying everything opens and the member lands on the Dashboard. For the crew, and in the demo, a small switch on top goes between the member's view and the admin; in the demo it also shows the member twice, new and paid.

- **Dashboard**: cards that sum it all up. The course (the offer, or "all lessons are yours" once paid), the inbox with how many messages are new, the lessons, the next Afterworkz (from the agenda in the admin), the next Invite (from CM.com) and a card about the member. Everything on it is real: nothing is counted that the site does not know yet.
- **Inbox**: one conversation per member with the crew. A welcome is put there at the first sign-in; the member finds it, with a 1 next to Inbox, once they have access. The inbox comes with paid access, and the site itself refuses a message from someone without it. Mind: a message the crew write to a member without access waits unread until that member pays. The words of the welcome are set in the admin under Settings. Where a message from the crew says `{name}`, the member's first name is filled in when it is shown; someone without a name yet gets the greeting without it.
- Two emails go with it, both under Emails in the admin: the crew get a note when a member writes, and a member gets "You have a message" when the crew write. Each goes out once per batch: not again while the earlier messages are still unread. The message itself is never in the email.

The code is `src/lib/inbox.ts` and `src/pages/api/inbox.ts`; the table is in `supabase/migrations/…_modezero_inbox.sql`.

### The admin

`/admin/` is for the crew. They log in like everyone else (`/login/`, an email address and six digits) and what they can do depends on their role:

| Role | Can do |
| --- | --- |
| Crew | The agenda |
| Admin | The agenda, the members, the inbox, the tickets, the emails and the analytics |
| Owner | All of that, the sales and the transfer to the bank, and who else comes in |

The address in `OWNER_EMAIL` is always an owner. That owner adds the others under Users and roles; a new crew member gets an invitation by email.

- **Agenda**: click the nights Afterworkz is on. The site shows the next one on Home and on Afterworkz within half a minute, and the Afterworkz page lists the coming ones. A night can carry a few words (a special edition), shown under the date. While no coming night is picked the site shows the next Tuesday by itself.
- **Members**: everyone who signed in, with a search box and a download as a list for a spreadsheet.
- **Inbox**: a chat. The members on the left, the ones that wait for an answer on top and their number next to Inbox in the menu; the conversation on the right, in bubbles, with a line to write on at the bottom (Enter sends). "New conversation" starts one with a member who has none. On top of the list stands **the welcome message**: a click shows it as the member will see it, with its words, who it is from and whether it is on. A change counts for people who sign in for the first time after it.
- **Tickets**: what CM.com has. Whether CM.com answers (and what is wrong when it does not), the coming and the past events, each with its ticket types, how many are sold and the price, a button to read again, and how prices are read (euros or cents).
- **Analytics**: what Google Analytics counted. See "Google Analytics and the card about cookies" above.
- **Emails**: what the site sends by itself, drawn as trigger and email. A click on an email opens a window on the left with the email as it will arrive (subject, sender, the black email itself) and its words next to it. Each can be changed (subject, heading, message, button, sender, where answers go): the login code, the welcome after a first sign-in, "You are in" after a payment, the reminder when a monthly payment fails, the note to the crew about a sale, the two about the inbox, and the invitation for a new crew member. All of them can be switched off except the login code. The sender has to be an address at the domain of `CONTACT_FROM`. Below it is the log of every email that went out, kept for 90 days, with an eye to look at the email as it was sent. A login code is masked in the log.
- **Users and roles**: who may come in, and as what.

All emails share one look, `emailShell` in `src/data/emails.ts`: black, chalk white, the emblem (the Ø alone, `public/email/mode-zero-symbol.png`) and the site's own typeface. The admin itself is light, like the member dashboard; only the emails it shows are black. The page is `src/pages/admin/index.astro`, what it does is in `src/scripts/admin.ts`, and every change goes through `src/pages/api/admin.ts`, which checks the role for each action. The tables are in `supabase/migrations/…_modezero_admin.sql`.

While `course.demo` is on, the "Go in" button also shows the admin, as a sample owner with made-up people. Nothing is read from or written to the database then.

### 12 December 2026: the Courses switch, tickets as CM.com says, the poster, Avi's films

- **Courses on or off.** The Courses page is hidden for now: not in the menu or the footer, `/courses/` answers "not found", and the buttons that led to it are gone (Home's Douceur chapter and the Teaching page say "Book us" instead). Nothing is deleted. The owner switches it in the admin, under Subscription: "Show the Courses page on the site". Until someone saves there, `pageOn` in `src/data/teaching.ts` counts (false). The login and the member dashboard stay where they are.
- **Ticket states follow CM.com.** A ticket's own status at CM.com (`ticket_status_type_id`) goes first: sold out there is "Sold out" here, not in sale is "Not on sale", door sale is "At the door", in reservation is "Reserved", and a hidden or offline ticket is not shown. Only a ticket that is online at CM.com can say "Last tickets" (10 or fewer left, or a tenth of its capacity) or follow its sale dates. When nothing can be bought, the invitation has no "Get tickets" button and says tickets are not on sale yet. The words are in `src/data/tickets.ts`.
- **The poster on the invitation.** The card on the Invite page shows the upright picture the shop names for sharing (the poster of the edition), with "Next edition" above the date. A shop without one shows its wide banner. The Tickets page keeps the wide banner. `/api/cm-banner/?k=poster` serves the poster.
- **Films of Avi dancing** are on the Teaching page, in place of the list of countries: six films from the folder "Avi Demo videos" as `public/video/avi-demo-<n>.mp4` (720 wide, made by `tools/demo_films.sh`), listed in `src/data/teaching.ts` (`demos`). A film loads only when someone presses play.

### The films on Home

The part "On film" on the home page shows one playlist of Mode Zero's YouTube channel. Which one is set in `src/data/films.ts`: the id is the part after `list=` in the playlist's link. The titles and pictures are read from the playlist's public feed by the server (no key needed) and kept for half an hour, so a film added to the playlist shows by itself. The pictures are served from the site's own address (`/api/yt-thumb/`), so a visitor's browser loads nothing from YouTube before they press play; then YouTube's player (youtube-nocookie.com) takes the place of the picture. While YouTube gives no films, the part stays off the page.

### The theme nights on Afterworkz

Under the photo row the Afterworkz page shows theme nights (Halloween, Christmas, birthdays…), each as a part with its own light, and "By the sea" at the end. They are folders of photos, kept in the admin under Photos (`/admin/photos/`, for owners and admins): add a night, give it a name, a line and a light, drag photos in (many at once), pick the wide photo behind, hide a night or remove it, change the order.

- **What the page shows**: per night the photo behind and up to six of the others, picked at random and picked again every hour. So adding photos to a folder, or taking some out, is all it takes. A night shows from four photos.
- **Photos** are made smaller in the browser (at most 1600 px) before they are sent, kept in Supabase Storage (the private bucket `afterworkz`) and served from the site's own address (`/api/photo/`). A folder holds up to 80.
- **The nights the site came with** (Halloween, Under the mirror ball, Up close) are in `src/data/afterworkz.ts` with photos from `media-src/afterworkz/`. They show in the admin too; from the first save there, a night counts as it is in the admin.
- **Nobody checks the photos**: what is in a folder can show on the page. Leave out photos in which another venue's name can be read.
- The line above the nights is `quote` in `src/data/afterworkz.ts`. The table is in `supabase/migrations/20261212211500_modezero_afterworkz_themes.sql`.

### The shop

`/shop/` sells products that are added in the admin, under Shop (`/admin/shop/`, for owners and admins): a name, a price in euros (btw included), pictures, a few sentences, details, sizes, and whether it is hidden, coming soon or for sale. "Shop" is always in the menu; while there are no products the page says the shop opens soon.

- **Pictures** are made smaller in the browser (at most 1600 px) before they are sent, kept in Supabase Storage (the private bucket `shop`) and served from the site's own address (`/api/shop-picture/`).
- **The bag** is kept in the buyer's browser. While there is something in it, the bar at the top of every page shows a bag with the number of pieces; it opens the bag.
- **Discount codes** are made in the admin under Shop, Discount codes: a code, and a share (%) or an amount (€) it takes off the products, once per order. A code can be switched off or removed, not changed. The buyer types it in the bag. Stripe shows it as a coupon, which the site makes at Stripe the first time someone pays with the code.
- **Checkout** (`/shop/checkout/`) comes between the bag and paying: the email address, the country first (every country: `countries` in `src/data/shop.ts` is empty, which means worldwide), then the address. "Continue to payment" opens Stripe Checkout, which then only asks how to pay; the address travels with the payment. Names, prices and the code never come from the browser: everything is looked up again when paying starts. What sending costs and the line about delivery are in `src/data/shop.ts`; sending costs nothing extra until an amount is filled in there. A checkout that was started and not paid is removed after three days.
- **Orders** show in the admin under Shop, Orders, from the moment they are paid, with what was ordered and where it goes; "Mark as sent" is for the crew's own overview. A paid order also sends an email to `CONTACT_TO`. The site learns that an order was paid from Stripe's webhook (`checkout.session.completed`, the same address as for the course) and from the thank-you page the buyer lands on.
- **Who makes and sends the pieces** is not connected: no print partner is linked yet. Until one is, someone sends each order by hand (or passes it on).
- **Examples**: while there are no real products on the shop, it shows three example products (`src/data/shop.ts`, drawn by `tools/shop_samples.py`): a T-shirt, a hoodie and a T-shirt that is coming soon. Since 12 December they go through the checkout like real products (Jurgen: "keep the product as real product"), so with Stripe live they can really be paid for; Stripe's page and the order name each as "(example product)". The shop pages are kept out of search engines meanwhile. The first real product that goes on the shop takes their place.

The tables are in `supabase/migrations/20261211121500_modezero_shop.sql` and `20261212225000_modezero_shop_codes.sql`.

### Keeping it safe

What the site does by itself, and where to find it:

- **Logging in** (`src/lib/members.ts`). A code is six digits, lasts 10 minutes and gets five guesses. Each guess is counted in the database before it is looked at, so guesses sent all at the same moment get five looks together too. An address gets 4 codes per quarter of an hour and 12 per day, one visitor 12 requests per quarter of an hour, and all together 300 per hour. Codes nobody used and sessions that ended are removed after two days.
- **Headers** (`src/middleware.ts` for every page, `public/_headers` for the files that are built ahead: keep the two the same). Every answer says what a page may load: scripts only from the site itself, SoundCloud's player and Cloudflare's visitor count, plus Google's tag while `GA_MEASUREMENT_ID` is set (never in the admin); frames only from SoundCloud and CM.com; forms only to the site and to Stripe. The site cannot be shown inside someone else's page, browsers are told to come over https only, and the dashboard, the admin, the login page and everything under `/api/` are never kept by a browser. A script written straight into a page does not run under these rules, so keep scripts in files (Astro does that by itself).
- **Forms from another site** are refused (Astro checks where a form comes from; the admin checks it once more).
- **Notes after a form** (`src/lib/note.ts`). When a form is sent without JavaScript, what went wrong travels to the next page in a cookie that lasts a minute. The address only says that something went wrong, so a link to the site cannot put words of its own on a page.
- **The booking form** (`src/lib/bookings.ts`). Five requests per visitor per hour and 40 from everyone together. The confirmation goes to whatever address was typed in, so it greets by name only when the name reads as a name. The waiting list tells the crew about an address once.
- **The database** has row level security on every table and no rules that let the public key in: only the Worker reads and writes, with the secret key.
- **Secrets** are in Cloudflare, never in this repo.

Worth doing in Cloudflare itself, once the domain is on: switch on Bot Fight Mode, and add a rate limiting rule for `/api/login/*` as a second lock next to the site's own.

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
- Set `demo` to `false` in `src/data/teaching.ts` (`course`): the "Go in" button and the sample dashboard and admin are for showing the site around.
- Put the right address in `OWNER_EMAIL`, log in at `/admin/` and add the crew.

## Credits

- Event photos: RH-Fotografie. Portraits of Avi: Michel Klink Fotografie.
- The invitation card on /invite/ is our own code. Two components on 21st.dev were the reference for how it behaves:
  "Premium Embossed Wedding Invitation with Vellum Reveal" by cathedral (a readable invitation under a cover that lifts,
  `21st.dev/r/cathedral/premium-embossed-wedding-invitation-with-vellum-reveal`) and "Ticket Card" by ham7a311
  (a ticket with a perforated stub, `21st.dev/r/ham7a311/ticket-card`).
