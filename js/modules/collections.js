// The Photos, Projects, Movies and Recommendations tabs on your profile.
import { icon } from './icons.js';
import { refreshProfilePanel } from './profile.js';
import { ps } from './state.js';
import { empty, entryBody, esc, prepareImage, safeHttpUrl, setBusy, toast } from './utils.js';

export const collectionConfig = {
  projects: { noun: 'project', fields: ['title', 'description', 'url', 'github_url', 'status'], labels: { title: 'Title', description: 'Description', url: 'Live link', github_url: 'GitHub link', status: 'Status' } },
  movies: { noun: 'movie', fields: ['title', 'release_year', 'rating', 'watched_on', 'review'], labels: { title: 'Title', release_year: 'Release year', rating: 'Your rating (0–10)', watched_on: 'Date watched', review: 'Your review' } },
  recommendations: { noun: 'recommendation', fields: ['title', 'description', 'url', 'category', 'affiliate_disclosure'], labels: { title: 'Title', description: 'Description', url: 'Link', category: 'Category', affiliate_disclosure: 'Affiliate disclosure' } }
};
const addButton = (formId, label) => `<div class="tab-actions"><button class="button" type="button" data-toggle-form="${formId}">${icon('plus')}<span>${esc(label)}</span></button></div>`;

// Photos: only images. (Videos and audio were removed; any you uploaded before are kept but not shown.)
export async function photosMarkup() {
  const { data: items, error } = await ps.supabase.from('media_items').select('*').eq('user_id', ps.currentUser.id).eq('media_type', 'image').order('created_at', { ascending: false });
  if (error) throw error;
  const tiles = [];
  const paths = (items || []).map(item => item.storage_path).filter(Boolean);
  const signedByPath = {};
  if (paths.length) { const signed = await ps.supabase.storage.from('user-media').createSignedUrls(paths, 3600); for (const entry of signed.data || []) if (entry.signedUrl) signedByPath[entry.path] = entry.signedUrl; }
  for (const item of items || []) {
    const url = signedByPath[item.storage_path] || safeHttpUrl(item.public_url) || null;
    tiles.push(`<figure class="photo-tile">${url ? `<button type="button" class="post-image-open photo" data-post-image="${esc(url)}" data-image-index="0" aria-label="Open photo"><img src="${esc(url)}" alt="${esc(item.title)}" loading="lazy"></button>` : '<p class="muted">Photo unavailable.</p>'}<figcaption><span>${esc(item.title)}</span><button class="text-button" type="button" data-delete-media="${item.id}" data-storage-path="${esc(item.storage_path || '')}" aria-label="Delete photo">${icon('trash')}</button></figcaption></figure>`);
  }
  return addButton('media-form', 'Add a photo') +
    `<form id="media-form" class="content-form" hidden><label>Photo<input name="file" type="file" accept="image/*" required></label><label>Caption (optional)<input name="title" maxlength="120"></label><button class="button primary" type="submit">Add photo</button><small class="muted">Only you can see your photo library. Photos are shrunk before upload to save space.</small></form>` +
    (tiles.length ? `<div class="photo-grid">${tiles.join('')}</div>` : empty('No photos yet.'));
}
function formFields(cfg) {
  return cfg.fields.map(f => {
    const label = cfg.labels[f];
    if (['description', 'review', 'affiliate_disclosure'].includes(f)) return `<label>${esc(label)}<textarea name="${f}" maxlength="2000"></textarea></label>`;
    if (f === 'status') return `<label>${esc(label)}<select name="status"><option>planning</option><option selected>in progress</option><option>completed</option><option>archived</option></select></label>`;
    const type = f === 'url' || f === 'github_url' ? 'url' : f === 'watched_on' ? 'date' : f === 'rating' || f === 'release_year' ? 'number' : 'text';
    const extra = f === 'title' ? 'required maxlength="160"' : f === 'rating' ? 'min="0" max="10" step="0.5"' : f === 'release_year' ? 'min="1880" max="2100"' : '';
    return `<label>${esc(label)}<input name="${f}" type="${type}" ${extra}></label>`;
  }).join('') + `<label>Who can see this?<select name="visibility"><option value="private" selected>Only me</option><option value="public">Public (shown on my profile)</option></select></label>`;
}
export async function collectionMarkup(table) {
  const cfg = collectionConfig[table];
  const { data, error } = await ps.supabase.from(table).select('*').eq('user_id', ps.currentUser.id).order('created_at', { ascending: false });
  if (error) throw error;
  const cards = (data || []).map(item => `<li class="entry-card">${entryBody(item)}<div class="entry-controls"><span class="badge ${item.visibility === 'public' ? 'badge-public' : ''}">${item.visibility === 'public' ? 'Public' : 'Only me'}</span><button class="text-button" type="button" data-toggle-entry-visibility="${item.id}" data-table="${table}" data-current="${item.visibility === 'public' ? 'public' : 'private'}">${item.visibility === 'public' ? 'Make private' : 'Make public'}</button><button class="text-button" type="button" data-delete-entry="${item.id}" data-table="${table}">Delete</button></div></li>`).join('');
  return addButton('collection-form', `Add a ${cfg.noun}`) +
    `<form id="collection-form" class="content-form" data-table="${table}" hidden>${formFields(cfg)}<button class="button primary" type="submit">Save</button></form>` +
    (cards ? `<ul class="entry-grid">${cards}</ul>` : empty(`No ${table} yet.`));
}
export async function submitCollection(form) {
  const table = form.dataset.table;
  if (!collectionConfig[table]) return;
  const fd = new FormData(form);
  const payload = { user_id: ps.currentUser.id };
  for (const [key, value] of fd.entries()) payload[key] = value === '' ? null : value;
  for (const key of ['rating', 'release_year']) if (payload[key] != null) payload[key] = Number(payload[key]);
  const { error } = await ps.supabase.from(table).insert(payload);
  if (error) return toast(error.message);
  toast('Saved.');
  await refreshProfilePanel();
}
export async function submitMedia(form) {
  const fd = new FormData(form);
  let file = fd.get('file');
  if (!file || !file.size) return toast('Choose a photo first.');
  if (!String(file.type).startsWith('image/')) return toast('Please choose an image.');
  setBusy(form, true, 'Preparing…');
  try {
    file = await prepareImage(file);
    if (file.size > 20 * 1024 * 1024) return toast('That photo is larger than 20 MB.');
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${ps.currentUser.id}/${crypto.randomUUID()}-${safeName}`;
    const upload = await ps.supabase.storage.from('user-media').upload(path, file, { upsert: false });
    if (upload.error) return toast(upload.error.message);
    const title = String(fd.get('title') || '').trim() || safeName.replace(/\.[^.]+$/, '').slice(0, 120) || 'Photo';
    const { error } = await ps.supabase.from('media_items').insert({ user_id: ps.currentUser.id, media_type: 'image', title, description: '', visibility: 'private', storage_path: path, public_url: null });
    if (error) { await ps.supabase.storage.from('user-media').remove([path]); return toast(error.message); }
    toast('Photo added.');
  } finally { setBusy(form, false); }
  await refreshProfilePanel();
}
