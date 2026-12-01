// Your profile, other members' profiles and picture cropping.
import { collectionMarkup, photosMarkup } from './collections.js';
import { icon } from './icons.js';
import { buildPostItems } from './posts.js';
import { go } from './router.js';
import { phoneAccountMarkup, updateIdentity } from './shell.js';
import { PAGE_SIZE, dom, ps } from './state.js';
import { adoptProfilePrefs } from './theme.js';
import { $, $$, avatarMarkup, empty, entryBody, esc, field, loadMoreMarkup, pageHead, safeHttpUrl, setBusy, toast } from './utils.js';

export async function loadProfile() {
  const { data, error } = await ps.supabase.from('profiles').select('*').eq('id', ps.currentUser.id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Your account exists, but its profile record was not created. Please contact support before creating another account.');
  ps.currentProfile = data;
  adoptProfilePrefs(data);
  updateIdentity();
}

const OWN_TABS = [['posts', 'Posts'], ['photos', 'Photos'], ['projects', 'Projects'], ['movies', 'Movies'], ['recommendations', 'Recommendations']];
const tabsMarkup = (tabs, active, attr) => `<nav class="tabs" role="tablist" aria-label="Profile sections">${tabs.map(([id, label]) => `<button type="button" role="tab" class="tab${id === active ? ' active' : ''}" ${attr}="${id}" aria-selected="${id === active}">${esc(label)}</button>`).join('')}</nav>`;
const bannerMarkup = url => `<div class="banner${url ? ' viewable' : ' banner-pattern'}"${url ? ` data-view-image="${esc(url)}" role="button" tabindex="0" aria-label="View banner"` : ''}>${url ? `<img src="${esc(url)}" alt="">` : ''}</div>`;

// --- Your own profile -----------------------------------------------------
export async function renderProfile() {
  const p = ps.currentProfile;
  const counts = await Promise.all([
    ps.supabase.from('friendships').select('id', { count: 'exact', head: true }).eq('status', 'accepted').or(`requester_id.eq.${ps.currentUser.id},addressee_id.eq.${ps.currentUser.id}`),
    ps.supabase.from('follows').select('follower_id', { count: 'exact', head: true }).eq('followed_id', ps.currentUser.id),
    ps.supabase.from('follows').select('followed_id', { count: 'exact', head: true }).eq('follower_id', ps.currentUser.id)
  ]);
  const [friends, followers, following] = counts.map(c => c.count || 0);
  const stats = [['Friends', friends], ['Followers', followers], ['Following', following]].map(([label, n]) => `<button type="button" class="stat" data-view="people" data-tab="friends"><strong>${n}</strong><span>${label}</span></button>`).join('');
  if (!OWN_TABS.some(([id]) => id === ps.profileTab)) ps.profileTab = 'posts';
  dom.viewContainer.classList.add('profile-view');
  dom.viewContainer.innerHTML = phoneAccountMarkup() +
    `<section class="profile-card">${bannerMarkup(safeHttpUrl(p.cover_url))}<div class="profile-top">${avatarMarkup(p, 'xl ring')}<div class="profile-id"><h1>${esc(p.display_name)}</h1><p class="handle">@${esc(p.username)}</p></div><button class="button" type="button" data-toggle-form="edit-panel">Edit profile</button></div>${p.bio ? `<p class="bio">${esc(p.bio)}</p>` : ''}<div class="stat-row">${stats}</div>` +
    `<div id="edit-panel" class="edit-panel" hidden><div class="profile-image-controls"><form id="avatar-upload-form" class="content-form"><label>Profile picture<input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" required></label><button class="button" type="submit">Upload picture</button></form><form id="cover-upload-form" class="content-form"><label>Banner<input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" required></label><button class="button" type="submit">Upload banner</button></form></div>` +
    `<form id="profile-form" class="content-form">${field('Display name', 'display_name', p.display_name, 'text', 'maxlength="60" required')}${field('Username', 'username', p.username, 'text', 'minlength="3" maxlength="24" pattern="[A-Za-z0-9_]+" required')}<label>Bio<textarea name="bio" maxlength="300">${esc(p.bio || '')}</textarea></label>${field('Website', 'website', p.website || '', 'url', 'placeholder="https://"')}<label>Who can see my profile?<select name="profile_visibility"><option value="public" ${p.profile_visibility === 'public' ? 'selected' : ''}>Everyone</option><option value="friends" ${p.profile_visibility === 'friends' ? 'selected' : ''}>Friends only</option></select></label><button class="button primary" type="submit">Save</button></form></div></section>` +
    tabsMarkup(OWN_TABS, ps.profileTab, 'data-profile-tab') + '<div id="profile-panel" class="tab-panel"></div>';
  await loadProfileTab(ps.profileTab);
}
export async function loadProfileTab(tab, { quiet = false } = {}) {
  const panel = $('#profile-panel');
  if (!panel) return;
  const token = (ps.panelToken = (ps.panelToken || 0) + 1);
  if (!quiet) panel.innerHTML = '<p class="muted">Loading…</p>';
  let html;
  try {
    if (tab === 'photos') html = await photosMarkup();
    else if (tab === 'posts') {
      const { data: posts, error } = await ps.supabase.from('posts').select('id,user_id,body,visibility,created_at,updated_at').eq('user_id', ps.currentUser.id).order('created_at', { ascending: false }).range(0, PAGE_SIZE - 1);
      if (error) throw error;
      ps.feedContext = { kind: 'mine', ids: [ps.currentUser.id], offset: (posts || []).length, lastDay: null };
      html = posts?.length ? `<div class="post-feed">${await buildPostItems(posts, { allowDelete: true })}</div>${loadMoreMarkup(posts.length)}` : `<div class="empty-card"><p>You haven’t posted yet.</p><button class="button" type="button" data-view="home">Write your first post</button></div>`;
    } else html = await collectionMarkup(tab);
  } catch (error) { html = `<p class="error-text">${esc(error?.message || 'Could not load this tab.')}</p>`; }
  if (token !== ps.panelToken || !$('#profile-panel')) return;
  panel.innerHTML = html;
}
// Switches tab without reloading the page.
export function switchProfileTab(tab) {
  if (ps.currentView === 'public-profile') return switchPublicTab(tab);
  ps.profileTab = tab;
  setActiveTab('data-profile-tab', tab);
  history.replaceState({}, '', 'profile.html' + (tab === 'posts' ? '' : `?tab=${tab}`));
  return loadProfileTab(tab);
}
export function refreshProfilePanel() { return ps.currentView === 'public-profile' ? Promise.resolve() : loadProfileTab(ps.profileTab, { quiet: true }); }
function setActiveTab(attr, tab) {
  $$(`[${attr}]`).forEach(b => { const on = b.getAttribute(attr) === tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
}

// --- Someone else's profile ----------------------------------------------
export async function renderPublicProfile() {
  if (!ps.viewedProfileId || ps.viewedProfileId === ps.currentUser.id) { go('profile'); return; }
  const { data: person, error } = await ps.supabase.from('profiles').select('id,username,display_name,bio,avatar_url,cover_url,website,profile_visibility,created_at').eq('id', ps.viewedProfileId).maybeSingle();
  if (error) throw error;
  if (!person) {
    dom.viewContainer.innerHTML = pageHead('Profile unavailable', 'This profile may be private or no longer available.') + '<button class="button" type="button" data-view="people">Back to people</button>';
    return;
  }
  const [{ data: friendship }, { data: following }, { data: iBlocked }, projectsRes, moviesRes, recsRes] = await Promise.all([
    ps.supabase.from('friendships').select('id,status,requester_id,addressee_id').or(`and(requester_id.eq.${ps.currentUser.id},addressee_id.eq.${person.id}),and(requester_id.eq.${person.id},addressee_id.eq.${ps.currentUser.id})`).maybeSingle(),
    ps.supabase.from('follows').select('follower_id').eq('follower_id', ps.currentUser.id).eq('followed_id', person.id).maybeSingle(),
    ps.supabase.from('blocks').select('blocked_id').eq('blocker_id', ps.currentUser.id).eq('blocked_id', person.id).maybeSingle(),
    ps.supabase.from('projects').select('*').eq('user_id', person.id).eq('visibility', 'public').order('created_at', { ascending: false }).limit(30),
    ps.supabase.from('movies').select('*').eq('user_id', person.id).eq('visibility', 'public').order('created_at', { ascending: false }).limit(30),
    ps.supabase.from('recommendations').select('*').eq('user_id', person.id).eq('visibility', 'public').order('created_at', { ascending: false }).limit(30)
  ]);
  const showcases = { projects: projectsRes.data || [], movies: moviesRes.data || [], recommendations: recsRes.data || [] };
  const tabs = [['posts', 'Posts'], ...['projects', 'Projects'].length ? [['projects', 'Projects'], ['movies', 'Movies'], ['recommendations', 'Recommendations']].filter(([id]) => showcases[id].length) : []];
  if (!tabs.some(([id]) => id === ps.profileTab) || iBlocked) ps.profileTab = 'posts';
  ps.publicProfile = { person, showcases, blocked: Boolean(iBlocked) };
  const friendshipAction = friendship?.status === 'accepted' ? `<span class="relationship-label">Friends</span><button class="button" type="button" data-message-user="${person.id}">Message</button>` : friendship?.status === 'pending' ? `<span class="muted">${friendship.requester_id === ps.currentUser.id ? 'Friend request sent' : 'Wants to be friends'}</span>` : friendship ? `<span class="muted">${esc(friendship.status)}</span>` : `<button class="button" type="button" data-add-friend="${person.id}">Add friend</button>`;
  const actions = iBlocked
    ? `<span class="muted">You blocked this person.</span><button class="button" type="button" data-unblock-user="${person.id}">Unblock</button>`
    : `${friendshipAction}<button class="button" type="button" data-toggle-follow="${person.id}">${following ? 'Unfollow' : 'Follow'}</button><button class="button subtle" type="button" data-report-user="${person.id}">Report</button><button class="button subtle danger" type="button" data-block-user="${person.id}">Block</button>`;
  const websiteUrl = safeHttpUrl(person.website);
  dom.viewContainer.classList.add('profile-view');
  dom.viewContainer.innerHTML = `<button class="text-button back-link" type="button" data-view="people" data-tab="discover">${icon('chevronLeft')}<span>People</span></button>` +
    `<section class="profile-card">${bannerMarkup(safeHttpUrl(person.cover_url))}<div class="profile-top">${avatarMarkup(person, 'xl ring')}<div class="profile-id"><h1>${esc(person.display_name)}</h1><p class="handle">@${esc(person.username)}${person.created_at ? ` · member since ${esc(new Date(person.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}` : ''}</p></div></div>${person.bio ? `<p class="bio">${esc(person.bio)}</p>` : ''}${websiteUrl ? `<p class="bio"><a href="${esc(websiteUrl)}" target="_blank" rel="noopener noreferrer">${esc(person.website)}</a></p>` : ''}<div class="inline-actions profile-actions">${actions}</div></section>` +
    (iBlocked ? '' : tabsMarkup(tabs, ps.profileTab, 'data-profile-tab') + '<div id="profile-panel" class="tab-panel"></div>');
  if (!iBlocked) await loadPublicTab(ps.profileTab);
}
export async function loadPublicTab(tab) {
  const panel = $('#profile-panel');
  const info = ps.publicProfile;
  if (!panel || !info) return;
  if (tab === 'posts') {
    const { data: posts, error } = await ps.supabase.from('posts').select('id,user_id,body,visibility,created_at,updated_at').eq('user_id', info.person.id).order('created_at', { ascending: false }).range(0, PAGE_SIZE - 1);
    if (error) { panel.innerHTML = `<p class="error-text">${esc(error.message)}</p>`; return; }
    ps.feedContext = { kind: 'person', ids: [info.person.id], offset: (posts || []).length, lastDay: null };
    const html = posts?.length ? `<div class="post-feed">${await buildPostItems(posts)}</div>${loadMoreMarkup(posts.length)}` : empty('No posts to show yet.');
    if ($('#profile-panel') === panel && ps.profileTab === 'posts') panel.innerHTML = html;
    return;
  }
  const rows = info.showcases[tab] || [];
  panel.innerHTML = rows.length ? `<ul class="entry-grid">${rows.map(item => `<li class="entry-card">${entryBody(item)}</li>`).join('')}</ul>` : empty('Nothing shared yet.');
}
function switchPublicTab(tab) {
  ps.profileTab = tab;
  setActiveTab('data-profile-tab', tab);
  return loadPublicTab(tab);
}
export async function submitProfile(form) {
  const fd = new FormData(form);
  const username = String(fd.get('username')).trim().toLowerCase();
  if (!/^[a-z0-9_]{3,24}$/.test(username)) return toast('Username must be 3–24 letters, numbers or underscores.');
  const { error } = await ps.supabase.from('profiles').update({ display_name: String(fd.get('display_name')).trim(), username, bio: fd.get('bio') || '', website: fd.get('website') || null, profile_visibility: fd.get('profile_visibility') }).eq('id', ps.currentUser.id);
  if (error) return toast(error.message);
  await loadProfile(); toast('Profile saved.'); renderProfile();
}
export function openProfileCropper(input, fieldName) {
  const file = input.files?.[0];
  if (!file) return;
  const allowed = ['image/jpeg','image/png','image/webp','image/gif'];
  if (!allowed.includes(file.type)) { toast('Use JPG, PNG, WEBP or GIF.'); input.value=''; return; }
  if (file.size > 10 * 1024 * 1024) { toast('Images must be 10 MB or smaller.'); input.value=''; return; }
  const image = new Image();
  const objectUrl = URL.createObjectURL(file);
  image.onload = () => {
    const isAvatar = fieldName === 'avatar_url';
    const width = 360, height = isAvatar ? 360 : 120;
    const modal = document.createElement('div');
    modal.className = 'crop-modal-backdrop';
    modal.innerHTML = `<section class="crop-modal" role="dialog" aria-modal="true" aria-labelledby="crop-title"><div class="crop-modal-head"><h2 id="crop-title">${isAvatar ? 'Crop profile picture' : 'Crop profile banner'}</h2><button type="button" class="icon-button" data-crop-cancel aria-label="Close">×</button></div><p class="muted">Drag the image to reposition it. Use the slider to zoom in or out.</p><canvas class="crop-canvas${isAvatar ? ' crop-circle' : ' crop-banner'}" aria-label="Image crop preview"></canvas><label class="crop-zoom">Zoom <input type="range" min="1" max="3" step="0.01" value="1" data-crop-zoom></label><div class="crop-modal-actions"><button type="button" class="button" data-crop-cancel>Cancel</button><button type="button" class="button primary" data-crop-save>Use this crop</button></div></section>`;
    document.body.append(modal);
    const canvas = modal.querySelector('canvas');
    canvas.width = width * 2; canvas.height = height * 2;
    const ctx = canvas.getContext('2d');
    const baseScale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const state = { image, input, file, fieldName, modal, canvas, ctx, width, height, baseScale, zoom:1, x:(width-image.naturalWidth*baseScale)/2, y:(height-image.naturalHeight*baseScale)/2, dragging:false, lastX:0, lastY:0, objectUrl };
    ps.activeCropper = state;
    const clamp = () => {
      const scale = state.baseScale * state.zoom;
      const dw = image.naturalWidth * scale, dh = image.naturalHeight * scale;
      state.x = Math.min(0, Math.max(width-dw, state.x));
      state.y = Math.min(0, Math.max(height-dh, state.y));
    };
    const draw = () => {
      clamp(); ctx.setTransform(2,0,0,2,0,0); ctx.clearRect(0,0,width,height);
      ctx.fillStyle = '#e5e7eb'; ctx.fillRect(0,0,width,height);
      const scale = state.baseScale * state.zoom;
      ctx.drawImage(image,state.x,state.y,image.naturalWidth*scale,image.naturalHeight*scale);
    };
    state.draw = draw; draw();
    modal.querySelector('[data-crop-zoom]').addEventListener('input', e => { const oldScale=state.baseScale*state.zoom; const nextZoom=Number(e.target.value); const nextScale=state.baseScale*nextZoom; state.x=width/2-(width/2-state.x)*(nextScale/oldScale); state.y=height/2-(height/2-state.y)*(nextScale/oldScale); state.zoom=nextZoom; draw(); });
    canvas.addEventListener('pointerdown', e => { state.dragging=true; state.lastX=e.clientX; state.lastY=e.clientY; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if(!state.dragging)return; const rect=canvas.getBoundingClientRect(); state.x+=(e.clientX-state.lastX)*width/rect.width; state.y+=(e.clientY-state.lastY)*width/rect.width; state.lastX=e.clientX; state.lastY=e.clientY; draw(); });
    canvas.addEventListener('pointerup', () => state.dragging=false);
    canvas.addEventListener('pointercancel', () => state.dragging=false);
    modal.querySelectorAll('[data-crop-cancel]').forEach(b=>b.addEventListener('click',()=>closeCropper(true)));
    modal.querySelector('[data-crop-save]').addEventListener('click',()=>{
      const output=document.createElement('canvas'); output.width=width*2; output.height=height*2;
      const out=output.getContext('2d'); out.setTransform(2,0,0,2,0,0); const scale=state.baseScale*state.zoom;
      out.drawImage(image,state.x,state.y,image.naturalWidth*scale,image.naturalHeight*scale);
      output.toBlob(blob=>{
        if(!blob){toast('Could not crop this image.');return;}
        const cropped=new File([blob], `${isAvatar?'profile-picture':'profile-banner'}.png`, {type:'image/png'});
        const transfer=new DataTransfer(); transfer.items.add(cropped); input.files=transfer.files;
        closeCropper(false); toast('Crop ready. Press the upload button to save it.');
      },'image/png');
    });
  };
  image.onerror = () => { URL.revokeObjectURL(objectUrl); input.value=''; toast('Could not open that image.'); };
  image.src = objectUrl;
}
export function closeCropper(clearInput) {
  if (!ps.activeCropper) return;
  const state=ps.activeCropper; state.modal.remove(); URL.revokeObjectURL(state.objectUrl);
  if(clearInput) state.input.value=''; ps.activeCropper=null;
}
export async function submitProfileImage(form, fieldName) {
  const file = new FormData(form).get('file');
  if (!file || !file.size) return toast('Choose an image first.');
  if (!file.type.startsWith('image/')) return toast('Please choose an image file.');
  if (file.size > 10 * 1024 * 1024) return toast('Images must be 10 MB or smaller.');
  const extension = file.type === 'image/png' ? 'png' : 'png';
  const path = `${ps.currentUser.id}/${fieldName}-${Date.now()}-${crypto.randomUUID()}.${extension}`;
  setBusy(form, true, 'Uploading…');
  try {
    const upload = await ps.supabase.storage.from('profile-media').upload(path, file, { upsert: false, contentType: file.type, cacheControl: '3600' });
    if (upload.error) throw upload.error;
    const { data } = ps.supabase.storage.from('profile-media').getPublicUrl(path);
    const { error } = await ps.supabase.from('profiles').update({ [fieldName]: data.publicUrl }).eq('id', ps.currentUser.id);
    if (error) { await ps.supabase.storage.from('profile-media').remove([path]); throw error; }
    await loadProfile(); toast(fieldName === 'avatar_url' ? 'Profile picture updated.' : 'Profile banner updated.'); renderProfile();
  } finally { setBusy(form, false); }
}
