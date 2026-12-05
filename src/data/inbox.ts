// The inbox: what the server and the admin page in the browser share.

/** The welcome a new member finds in their inbox. {name} becomes their first name. */
export interface Welcome {
  on: boolean;
  from: string;
  body: string;
}
export const WELCOME: Welcome = {
  on: true,
  from: 'Mode Zero',
  // a member reads this once they have access: the inbox is closed until then
  body: "Welcome in, {name}.\n\nThis is your inbox. Messages from us land here, and this is also where you write with Avi.\n\nHave a look around: the lessons are in the menu.",
};

/**
 * A message from the crew with {name} filled in. It is filled in when the message is shown, not
 * when it is sent: someone new has no name yet, and gets theirs in the greeting once they add it.
 * Without a name the greeting does without: "Welcome in, {name}." reads "Welcome in."
 */
export function withName(body: string, name?: string | null) {
  const first = (name ?? '').trim().split(/\s+/)[0];
  if (first) return body.replace(/\{name\}/g, first);
  return body.replace(/(^|\n)\{name\}[,!]?[ \t]*(\p{L})/gu, (_all, start: string, letter: string) => start + letter.toUpperCase()).replace(/[ \t]*,?[ \t]*\{name\}/g, '');
}
