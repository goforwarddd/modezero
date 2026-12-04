// Invite, the party four times a year.
// The next edition comes from CM.com by itself (src/lib/cm.ts). Until the CM.com token is set,
// or when there is no edition on sale, `next` below is used; leave it null for "to be announced".

export interface ManualEdition {
  /** YYYY-MM-DD */
  date: string;
  time?: string;
  venue?: string;
  city?: string;
  /** The CM.com shop link for this edition. */
  ticketUrl?: string;
}

export const invite = {
  next: null as ManualEdition | null,
  // Past editions with photos, newest first. `folder` is the folder under media-src/invite/.
  editions: [
    { folder: '2026-11', date: '2026-11-21', venue: 'Sir Winston Club', name: '' },
    { folder: '2026-08', date: '2026-08-22', venue: 'Sir Winston Club', name: '' },
    { folder: '2026-02', date: '2026-02-27', venue: '', name: '' },
  ],
  // Vertical film clips in public/video/, with their stills in media-src/posters/.
  clips: [1, 2, 3, 4, 5, 6],
};
