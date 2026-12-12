// The admin's Photos page (/admin/photos/): the theme nights of the Afterworkz page and the folder
// of photos of each. Photos are made smaller here in the browser before they are sent.
export {};

interface Photo {
  src: string;
  w: number;
  h: number;
}
interface Theme {
  id: string;
  title: string;
  line: string;
  light: string;
  status: 'shown' | 'hidden';
  photos: Photo[];
  cover: string;
}

const root = document.querySelector<HTMLElement>('[data-photos-admin]');
const data = JSON.parse(document.getElementById('photos-data')?.textContent ?? '{}') as { themes: Theme[]; fewest: number; most: number; demo: boolean };
let themes = data.themes ?? [];
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = root ?? document) => r.querySelector<T>(s);
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function act(label: string, run: (b: HTMLButtonElement) => void) {
  const b = el('button', '', label);
  b.type = 'button';
  b.addEventListener('click', () => run(b));
  return b;
}
async function ask(body: Record<string, unknown>): Promise<Record<string, any>> {
  try {
    const res = await fetch('/api/photos-admin/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return (await res.json()) as Record<string, any>;
  } catch {
    return { ok: false, message: 'No connection. Try again.' };
  }
}

/* ── the list of nights ── */
const list = $('[data-themes]');
function drawThemes() {
  if (!list) return;
  list.replaceChildren(
    ...themes.map((t, i) => {
      const li = el('li', 'sadm-row wide');
      const thumb = el('span', 'sadm-thumb wide');
      const cover = t.photos.find((p) => p.src === t.cover) ?? t.photos[0];
      if (cover) {
        const img = el('img');
        img.src = cover.src;
        img.alt = '';
        img.loading = 'lazy';
        thumb.append(img);
      }
      const words = el('div');
      const few = t.photos.length < data.fewest;
      const state = el('span', `sadm-state ${t.status === 'shown' && !few ? 'on' : ''}`, t.status === 'hidden' ? 'Hidden' : few ? `Needs ${data.fewest} photos` : 'Shown');
      const sub = el('p', 'quiet', `${t.photos.length} ${t.photos.length === 1 ? 'photo' : 'photos'} `);
      sub.append(state);
      words.append(el('p', '', t.title), sub);
      const acts = el('div', 'sadm-acts');
      const up = act('Up', () => move(t.id, -1));
      const down = act('Down', () => move(t.id, 1));
      up.disabled = i === 0;
      down.disabled = i === themes.length - 1;
      up.setAttribute('aria-label', `Move ${t.title} up`);
      down.setAttribute('aria-label', `Move ${t.title} down`);
      acts.append(
        act('Change', () => edit(t)),
        up,
        down,
        act('Remove', (b) => {
          // a second press removes: the first only asks
          if (b.dataset.sure) return void drop(t.id);
          b.dataset.sure = '1';
          b.textContent = 'Sure? Remove';
          setTimeout(() => {
            delete b.dataset.sure;
            b.textContent = 'Remove';
          }, 4000);
        }),
      );
      li.append(thumb, words, acts);
      return li;
    }),
  );
  const none = $('[data-no-themes]');
  if (none) none.hidden = themes.length > 0;
}
async function move(id: string, by: number) {
  const answer = await ask({ action: 'theme-move', id, by });
  if (answer.themes) themes = answer.themes;
  else if (answer.demo) {
    const at = themes.findIndex((t) => t.id === id);
    const to = at + by;
    if (to >= 0 && to < themes.length) [themes[at], themes[to]] = [themes[to], themes[at]];
  }
  drawThemes();
}
async function drop(id: string) {
  const answer = await ask({ action: 'theme-drop', id });
  if (answer.themes) themes = answer.themes;
  else if (answer.demo) themes = themes.filter((t) => t.id !== id);
  if (editing?.id === id && form) form.hidden = true;
  drawThemes();
}

/* ── the form ── */
const form = $<HTMLFormElement>('[data-edit]');
const say = $('[data-say]');
const pics = $('[data-pics]');
let editing: Theme | undefined;
let photos: Photo[] = [];
let cover = '';
const field = <T extends HTMLElement = HTMLInputElement>(name: string) => form!.elements.namedItem(name) as unknown as T;

function drawPhotos() {
  if (!pics) return;
  if (!photos.some((p) => p.src === cover)) cover = photos.find((p) => p.w > p.h)?.src ?? photos[0]?.src ?? '';
  const items = photos.map((photo, i) => {
    const li = el('li', photo.src === cover ? 'cover' : '');
    const img = el('img');
    img.src = photo.src;
    img.alt = `Photo ${i + 1}${photo.src === cover ? ', the one behind' : ''}`;
    img.loading = 'lazy';
    const acts = el('div', 'sadm-acts');
    if (photo.src !== cover)
      acts.append(
        act('Behind', () => {
          cover = photo.src;
          drawPhotos();
        }),
      );
    else acts.append(el('span', 'quiet', 'Behind'));
    acts.append(
      act('Remove', () => {
        photos = photos.filter((p) => p !== photo);
        drawPhotos();
      }),
    );
    li.append(img, acts);
    return li;
  });
  const add = el('li');
  const label = el('label', 'sadm-add', 'Add photos');
  const input = el('input');
  input.type = 'file';
  input.accept = 'image/jpeg,image/png,image/webp';
  input.multiple = true;
  input.addEventListener('change', () => input.files && upload([...input.files]));
  label.append(input);
  add.append(label);
  pics.replaceChildren(...(photos.length < data.most ? [add] : []), ...items);
}

// a photographer's file is far larger than the page needs: it is drawn again at most 1600 px on
// its long side and sent as WebP (JPEG where the browser cannot make WebP)
async function smaller(file: File): Promise<{ url: string; w: number; h: number }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const webp = canvas.toDataURL('image/webp', 0.84);
  return { url: webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.86), w: canvas.width, h: canvas.height };
}
let sending = false;
async function upload(files: File[]) {
  if (sending) return;
  sending = true;
  const room = data.most - photos.length;
  const batch = files.slice(0, room);
  let failed = 0;
  for (const [i, file] of batch.entries()) {
    if (say) say.textContent = `Sending photo ${i + 1} of ${batch.length}…`;
    try {
      const made = await smaller(file);
      const answer = await ask({ action: 'photo-add', photo: made.url });
      if (answer.ok && answer.url) photos.push({ src: answer.url, w: made.w, h: made.h });
      // the demo keeps nothing: the photo shows here, from this browser only
      else if (answer.demo) photos.push({ src: made.url, w: made.w, h: made.h });
      else failed++;
    } catch {
      failed++;
    }
    drawPhotos();
  }
  sending = false;
  if (say)
    say.textContent = [
      failed ? `${failed} ${failed === 1 ? 'photo' : 'photos'} could not be used.` : '',
      files.length > room ? `A night holds up to ${data.most} photos: ${files.length - room} were left out.` : '',
      batch.length - failed > 0 ? 'Press Save to keep them.' : '',
    ]
      .filter(Boolean)
      .join(' ');
}

function edit(t?: Theme) {
  if (!form) return;
  editing = t;
  photos = [...(t?.photos ?? [])];
  cover = t?.cover ?? '';
  field('title').value = t?.title ?? '';
  field('line').value = t?.line ?? '';
  field<HTMLSelectElement>('light').value = t?.light ?? 'xmas';
  field<HTMLSelectElement>('status').value = t?.status === 'hidden' ? 'hidden' : 'shown';
  const title = $('[data-edit-title]');
  if (title) title.textContent = t ? t.title : 'New night';
  if (say) say.textContent = '';
  drawPhotos();
  form.hidden = false;
  form.scrollIntoView({ block: 'start', behavior: 'smooth' });
  field('title').focus({ preventScroll: true });
}
$('[data-new]')?.addEventListener('click', () => edit());
$('[data-cancel]')?.addEventListener('click', () => form && (form.hidden = true));
form?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  if (say) say.textContent = 'Saving…';
  const theme = {
    id: editing?.id ?? '',
    title: field('title').value,
    line: field('line').value,
    light: field<HTMLSelectElement>('light').value,
    status: field<HTMLSelectElement>('status').value,
    photos,
    cover,
  };
  const answer = await ask({ action: 'theme-save', theme });
  if (say) say.textContent = answer.message ?? '';
  if (answer.themes) themes = answer.themes;
  if (answer.ok && !answer.demo) form.hidden = true;
  drawThemes();
});

drawThemes();
