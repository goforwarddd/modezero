// The states a ticket type can be in, and the words the site uses for each. A state follows what
// CM.com says about the ticket (src/lib/cm.ts, ticketState): its status there goes first, then its
// sale dates, then what is left of it.
export type TicketState = 'on-sale' | 'last' | 'sold-out' | 'not-yet' | 'closed' | 'not-on-sale' | 'door' | 'reserved';

export const TICKET_STATE: Record<TicketState, string> = {
  'on-sale': 'On sale',
  last: 'Last tickets',
  'sold-out': 'Sold out',
  'not-yet': 'Not on sale yet',
  closed: 'Sale closed',
  // CM.com's own statuses for a ticket that cannot be bought online now
  'not-on-sale': 'Not on sale',
  door: 'At the door',
  reserved: 'Reserved',
};

/** Can it be bought in the shop now? */
export const buyable = (state: TicketState) => state === 'on-sale' || state === 'last';
/** Is it gone for good (for the line through its name)? */
export const gone = (state: TicketState) => state === 'sold-out' || state === 'closed';
