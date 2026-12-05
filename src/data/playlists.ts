// Mode Zero's legacy playlists on SoundCloud (the "Playlist of the week" series, which ended with
// volume 405), newest first. On the site they are shown as an archive, not as something current.
//
// Each volume has its address on SoundCloud, and its tracks as they are listed there (title, who
// posted it, length in seconds). The tracks are kept here so the list shows at once and nothing is
// loaded from SoundCloud before someone presses play. The cover of a volume is the picture
// media-src/covers/<volume>.jpg.
//
// To add a volume: put it on top with its address, save its cover in media-src/covers/, run
// `npm run media`, and fill in the tracks (tools/playlists.py reads them from SoundCloud).
// A volume without tracks still plays; its list then fills in once it is playing.

export interface Track {
  title: string;
  by: string;
  seconds: number;
}

export interface Playlist {
  vol: number;
  url: string;
  tracks: Track[];
}

export const playlists: Playlist[] = [
  {
    vol: 405,
    url: 'https://soundcloud.com/modezero/sets/playlist405',
    tracks: [
      { title: "Say You'll Find Me", by: "NelsonFreitas", seconds: 159 },
      { title: "N'kre Fica Ku Bo Pa Sempri", by: "DJ JJ Kizz", seconds: 260 },
      { title: "É Ela", by: "Dj K.R.U.M. - Creator of Your Vibe", seconds: 173 },
      { title: "LaRocaBeatz - Kia Ndanda", by: "Dj LaRoca", seconds: 187 },
      { title: "Almost Too Great", by: "DJ Visser", seconds: 228 },
      { title: "Por Voce", by: "Dj Swari & Dj Kinuk ( KSBeats )", seconds: 280 },
      { title: "Pandzado (Dj Erne-PI ft. Munna's)", by: "DJ ERNE-PI •KIZZVIBES-MUSIC•", seconds: 206 },
      { title: "Filha mal Criada ( Urban Kiz)", by: "SAFIR'S BEATS", seconds: 202 },
      { title: "Atlantika", by: "DJ Corazón Coração", seconds: 186 },
      { title: "02. Dj Papito x Juvencio Matine x Daniela Dion - Mel na saia", by: "Djpapito", seconds: 180 },
      { title: "Sèduza Beatz - Attention", by: "Sèduza Beatz", seconds: 143 },
      { title: "MALCOM BEATZ x Luana Rey - Te Amo (Audio Official)", by: "Malcom Beatz", seconds: 259 },
      { title: "Dj Ensō - Cola Bem", by: "Dj Ensō", seconds: 140 },
      { title: "No More", by: "DJ OOO", seconds: 250 },
      { title: "Mowjah - Obrigado (ft Lion) 87BPM", by: "MowjahOnTheBeatz (Dj Mow)", seconds: 240 },
    ],
  },
  {
    vol: 404,
    url: 'https://soundcloud.com/modezero/sets/ode-zero-playlist-of-the-week',
    tracks: [
      { title: "Da Da", by: "The Nitrox", seconds: 210 },
      { title: "dj ichigo ft andredson keys - aceita so", by: "djichigoyakuza", seconds: 232 },
      { title: "La Rochelle Kizomba Festival Dj Jarryd ft Kulu Ganja - T'es OK Kizzhall", by: "Roxane Rosana", seconds: 160 },
      { title: "Me Machuca a Noite Toda (Ghetto zouk)", by: "SAFIR'S BEATS", seconds: 198 },
      { title: "Dj Snakes x Nice Life - Mbina", by: "Dj Snakes Kizomba", seconds: 258 },
      { title: "Dj Hegza feat. Ky Sheny - Degustar", by: "DJ HEGZA (Kizomba / Urban Kiz)", seconds: 172 },
      { title: "DJ Dva - Tarraxo Jealousy RMX", by: "Dj Dva", seconds: 184 },
      { title: "Dj Drew-Olha ela", by: "Dj Drew", seconds: 227 },
      { title: "Amor Sincero ft J.Mabiala", by: "DJ WILLY G", seconds: 247 },
      { title: "Sous La Lune - HeartBeats Pro feat. Soulaxx", by: "HeartBeats Pro", seconds: 210 },
      { title: "Dj Diablo x Lion Singer - Nossa Batida", by: "DJ Diablo", seconds: 197 },
      { title: "Munna's Music x Tsukaya Ozawa - I miss your touch (Audio Official)", by: "Munna's Music", seconds: 213 },
      { title: "Edge", by: "Mr.Madpac", seconds: 195 },
      { title: "MALCOM BEATZ x Islanne x ‪Kaysha‬ - Ça Sera Toujours Toi (Audio Official)", by: "Malcom Beatz", seconds: 186 },
      { title: "How to save a life remix kizomba [FREE DOWNLOAD ]", by: "DJ Sam Gold", seconds: 207 },
    ],
  },
  {
    vol: 403,
    url: 'https://soundcloud.com/modezero/sets/playlist403',
    tracks: [
      { title: "Deixa so - Dj Eden . The Nitrox . Crazy B", by: "Dj Eden", seconds: 208 },
      { title: "Kwala", by: "Mestah", seconds: 146 },
      { title: "Dj Mehdi - Samantha", by: "DJ Mehdi", seconds: 152 },
      { title: "Sarita - Dj Jack Ft. Rei de Chicumbane", by: "Dj Jack kizomba", seconds: 168 },
      { title: "DJ Remcy & The Nitrox - Tem Fogo", by: "DJ Remcy Official", seconds: 205 },
      { title: "MALCOM BEATZ x Luana Rey x Lino Valtieri - Em Todo Lugar (Audio Official)", by: "Malcom Beatz", seconds: 206 },
      { title: "DJ SAvvy x Tamyris Moiane - Esperança", by: "DJ SAvvy", seconds: 214 },
      { title: "Leoa", by: "Dj K.R.U.M. - Creator of Your Vibe", seconds: 193 },
      { title: "Quero Te Amar (feat. Smile Drama Beatz)", by: "Button Rose", seconds: 170 },
      { title: "MystersB - Jusqu'à Ma porte", by: "MystersB", seconds: 191 },
      { title: "Sequência Cunt - DJ Olharys ✨", by: "Dj Olharys ✨️", seconds: 193 },
      { title: "Fica Mais Um Pouco (feat. Timeless Secrets)", by: "DJ NANDES", seconds: 170 },
      { title: "REBOLA - Tony Pirata x Dj Chad x Safir's Beats", by: "DJ CHAD KIZOMBA SEMBA", seconds: 147 },
      { title: "DJ Madej - Lupos [Prod by DJ Madej] 2025", by: "DJ Madej", seconds: 219 },
      { title: "Munna's Music x Luana Rey - Tu não vale a pena (Audio Official)", by: "Munna's Music", seconds: 191 },
    ],
  },
  {
    vol: 402,
    url: 'https://soundcloud.com/modezero/sets/playlist402',
    tracks: [
      { title: "Meu Amor feat. DJ CHAD [FREE DOWNLOAD]", by: "DJ Sam Gold", seconds: 225 },
      { title: "Dança Dela DJ J'Larious ft Button Rose", by: "DJ J'Larious", seconds: 206 },
      { title: "MALCOM BEATZ x Naazir Ojesh x Luana Rey - Apni Mitti Yaad Aati Hai Tem", by: "Malcom Beatz", seconds: 219 },
      { title: "Loco Loco", by: "DJ Antony TarraXa", seconds: 173 },
      { title: "My Turn To Feel the Heat (Andrew Placid mashup)", by: "Andrew Placid", seconds: 212 },
      { title: "Angela Remix", by: "DJ Sam Gold", seconds: 189 },
      { title: "Dj Alnova x Puto X - Tanjirō", by: "Dj Alnova", seconds: 166 },
      { title: "Gamamo", by: "Mestah", seconds: 138 },
      { title: "DJ Fox & DJ Rax - Blvck Edition", by: "DJ FOX", seconds: 219 },
      { title: "Dj Lova Ft Esse e o Flow - Tarraxa", by: "DJ LOVA", seconds: 174 },
      { title: "Dj Ecozinho feat. Tio IA - Cazenga Meu Bairro [2026]", by: "Dj Ecozinho", seconds: 296 },
      { title: "Pourquoi?", by: "DJ JJ Kizz", seconds: 254 },
      { title: "Dj Lee Ross x Jayon Tivane - Do teu Lado", by: "Dj Lee Ross", seconds: 191 },
      { title: "Já Não Quero", by: "DJ Glight", seconds: 216 },
    ],
  },
  {
    vol: 401,
    url: 'https://soundcloud.com/modezero/sets/playlist401',
    tracks: [
      { title: "Podes Ate Fugir", by: "DJ David Ruela", seconds: 160 },
      { title: "Teu amor", by: "DJ Sorin", seconds: 225 },
      { title: "Tropa", by: "Cef Tanzy", seconds: 172 },
      { title: "Camisa 10 (Primavera)", by: "Edgar Domingos", seconds: 152 },
      { title: "Filho do Zua - Não Me Deixa", by: "SUPER KIZOMBA", seconds: 155 },
      { title: "Ta Maluco", by: "DJ CHAD KIZOMBA SEMBA", seconds: 193 },
      { title: "Sempre ao Seu Lado - Dj Yami x 4nonymous Music", by: "Dj Yami", seconds: 218 },
      { title: "DJ Papa Luc - APROXIMA (ft. Delio Tala) | 2026", by: "DJ Papa Luc", seconds: 197 },
      { title: "Minha Querida", by: "DJ Style Of Music", seconds: 195 },
      { title: "Dj Ichigo Feat Puto X - Va Bene", by: "djichigoyakuza", seconds: 188 },
      { title: "Agora Gira", by: "DJ Antony TarraXa", seconds: 191 },
      { title: "Perdona me - Dj Eden , Acacia music", by: "Dj Eden", seconds: 178 },
      { title: "Motema Na Ngai - Dj Neo", by: "Dj NeoBeatz 🇨🇻🇪🇸", seconds: 212 },
      { title: "Dj Levsky & Dj Kizzmi - Jah Ja ( Douceur Version )", by: "Dj Levsky", seconds: 192 },
      { title: "[FREE] Faith (UrbanKiz Beat)", by: "Makumba BeatZ ®", seconds: 223 },
    ],
  },
  {
    vol: 400,
    url: 'https://soundcloud.com/modezero/sets/playlist400',
    tracks: [
      { title: "Me Fala - Dj Neobeatz & Tony Z", by: "Dj NeoBeatz 🇨🇻🇪🇸", seconds: 206 },
      { title: "Minha mana", by: "Dj Colts Kizomba", seconds: 209 },
      { title: "Luzes da Noite", by: "DJ Vieland", seconds: 181 },
      { title: "Dj Shark - Louco Por Ela", by: "Dj Shark", seconds: 190 },
      { title: "Rainha do Baile - Dj Pankadas", by: "DJ Pankadas", seconds: 248 },
      { title: "Dj Ensō ft. Molly Luna - Quédate", by: "Dj Ensō", seconds: 203 },
      { title: "NZOLA NA NGANA (ORIGINAL) [feat. Lüeji]", by: "Dj Puto X", seconds: 264 },
      { title: "Sweet Love (Munna's Music Remix) | 2026", by: "Munna's Music", seconds: 232 },
      { title: "É PECADO.mp3", by: "Thebest KingMalandro Official", seconds: 132 },
      { title: "Touch Me", by: "DJ Corazón Coração", seconds: 223 },
      { title: "MALCOM BEATZ x Luana Rey x Marua Luz - Sempre Vou Te Amar", by: "Malcom Beatz", seconds: 214 },
      { title: "Mamã Carole", by: "DJ Style Of Music", seconds: 177 },
      { title: "NOTRE HISTOIRE KOMPA", by: "DJ Antony TarraXa", seconds: 213 },
      { title: "My Only Truth", by: "DJ JJ Kizz", seconds: 259 },
      { title: "DJVAXX FEAT JUVENCIO VEM CA TARRAXO VIBE", by: "Dj Vaxx", seconds: 218 },
    ],
  },
];
