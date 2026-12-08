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
  // 20 February 2027 (Jurgen, 8 December 2026). Venue and time are not known yet.
  next: { date: '2027-02-20' } as ManualEdition | null,
  // The best photos across all editions, in the four rows that drift past by themselves
  // (keys under media-src/invite/). Each row has one photo of the whole room among the couples.
  best: [
    ['2026-02/251', '2026-11/145', 'ten-years/134', '2026-08/006', '2026-11/007'],
    ['2026-08/152', 'ten-years/063', '2026-11/068', '2026-02/061', '2026-08/163'],
    ['2026-11/151', '2026-08/028', 'ten-years/137', '2026-02/229', 'ten-years/116'],
    ['2026-02/200', '2026-11/163', 'ten-years/158', '2026-11/045', '2026-08/109'],
  ],
  // A row goes round without end, so it can hold as many photos as you like: more photos only
  // means it takes longer before the first one comes by again.
  // The folders they come from: 2026-11 (21 November 2026, Sir Winston Club), 2026-08 (22 August 2026,
  // Sir Winston Club), 2026-02 (27 February 2026) and ten-years (the ten years night, cut free of the
  // logo strip the photographer put on). More photos of each night are in those folders, ready to swap in.
};
