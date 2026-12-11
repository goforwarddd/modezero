// The films on the home page: one playlist of Mode Zero's YouTube channel.
// To show another playlist, put its id here: it is the part after "list=" in the playlist's link.
// The titles and pictures are read from YouTube by src/lib/youtube.ts, so a film added to the
// playlist shows on the site by itself (within half an hour).
export const films = {
  playlist: 'PLDABlHYsBkO2TkoslZYbM_dbqaMYevOrV',
  /** How many films show at most (YouTube's feed gives the first fifteen of a playlist). */
  max: 12,
};
