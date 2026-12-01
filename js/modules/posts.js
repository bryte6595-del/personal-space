// Posts, likes, comments and the Home feed.
import { icon } from './icons.js';
import { PAGE_SIZE, dom, ps } from './state.js';
import { $, avatarMarkup, dayKey, dayLabel, empty, esc, loadMoreMarkup, openImageViewer, prepareImage, profileLink, setBusy, shortDate, timeLabel, toast } from './utils.js';

const UNKNOWN = id => ({ id, display_name: 'Member', username: 'unknown' });
const likeLabel = liked => (liked ? 'Liked' : 'Like');

// --- Comments -------------------------------------------------------------
function commentMarkup(comment, all, depth, ctx) {
  const person = ctx.profileById[comment.user_id] || UNKNOWN(comment.user_id);
  const replies = all.filter(x => x.parent_comment_id === comment.id);
  const like = ctx.likesById[comment.id] || { count: 0, mine: false };
  const mine = comment.user_id === ps.currentUser.id;
  return `<div class="post-comment${depth ? ' post-reply' : ''}" data-comment="${comment.id}"><div class="comment-head">${profileLink(person)}<span class="post-meta">${esc(shortDate(comment.created_at))}, ${esc(timeLabel(comment.created_at))}</span></div><p class="comment-body">${esc(comment.body)}</p><div class="comment-actions"><button class="text-button comment-like-button${like.mine ? ' liked' : ''}" type="button" data-toggle-comment-like="${comment.id}" aria-pressed="${like.mine}">${icon('heart')}<span class="like-label">${likeLabel(like.mine)}</span> <span data-comment-like-count="${comment.id}">${like.count || ''}</span></button>${depth === 0 ? `<button class="text-button" type="button" data-reply-comment="${comment.id}" data-post-id="${comment.post_id}">Reply</button>` : ''}${mine ? `<button class="text-button" type="button" data-edit-comment="${comment.id}">Edit</button><button class="text-button" type="button" data-delete-comment="${comment.id}" data-post-id="${comment.post_id}">Delete</button>` : ''}</div>${mine ? `<form class="edit-comment-form" data-edit-comment-form="${comment.id}" data-post-id="${comment.post_id}" hidden><input name="body" maxlength="2000" value="${esc(comment.body)}" required><button class="button" type="submit">Save</button></form>` : ''}<form class="reply-form" data-reply-form="${comment.id}" data-post-id="${comment.post_id}" hidden><input name="body" maxlength="2000" placeholder="Write a reply…" required><button class="button" type="submit">Reply</button></form>${depth === 0 && replies.length ? `<div class="comment-replies">${replies.map(reply => commentMarkup(reply, all, 1, ctx)).join('')}</div>` : ''}</div>`;
}
const commentListMarkup = (comments, ctx) => comments.filter(c => !c.parent_comment_id).map(c => commentMarkup(c, comments, 0, ctx)).join('');
const countText = n => `${n} ${n === 1 ? 'comment' : 'comments'}`;

async function commentContext(comments, knownProfiles = []) {
  const ids = [...new Set(comments.map(c => c.user_id))].filter(id => !knownProfiles.some(p => p.id === id));
  let extra = [];
  if (ids.length) { const r = await ps.supabase.from('profiles').select('id,username,display_name,avatar_url').in('id', ids); if (r.error) throw r.error; extra = r.data || []; }
  const profileById = Object.fromEntries([...knownProfiles, ...extra].map(p => [p.id, p]));
  const likesById = {};
  if (comments.length) {
    const r = await ps.supabase.from('post_comment_likes').select('comment_id,user_id').in('comment_id', comments.map(c => c.id));
    if (r.error) throw r.error;
    for (const like of r.data || []) { const item = (likesById[like.comment_id] ||= { count: 0, mine: false }); item.count++; if (like.user_id === ps.currentUser.id) item.mine = true; }
  }
  return { profileById, likesById };
}
// Reloads only one post's comments. The rest of the page (and what you are typing) stays exactly as it is.
export async function refreshPostComments(postId) {
  const card = $(`[data-post-card="${postId}"]`);
  const list = card && $('.comment-list', card);
  if (!list) return;
  const { data, error } = await ps.supabase.from('post_comments').select('id,post_id,user_id,parent_comment_id,body,created_at').eq('post_id', postId).order('created_at', { ascending: true });
  if (error) return toast(error.message);
  const comments = data || [];
  const ctx = await commentContext(comments);
  list.innerHTML = commentListMarkup(comments, ctx);
  const counter = $('[data-comment-count]', card);
  if (counter) counter.textContent = countText(comments.length);
}

// --- Post cards ----------------------------------------------------------
// Returns the cards (with "Today / Yesterday" dividers when asked) without a wrapper, so more can be added later.
export async function buildPostItems(posts, { allowDelete = false, separators = false, prevDay = null } = {}) {
  const postIds = posts.map(p => p.id);
  const userIds = [...new Set(posts.map(p => p.user_id))];
  const [mediaResult, likesResult, commentsResult, profilesResult] = await Promise.all([
    ps.supabase.from('post_media').select('id,post_id,user_id,storage_path,position').in('post_id', postIds).order('position', { ascending: true }),
    ps.supabase.from('post_likes').select('post_id,user_id').in('post_id', postIds),
    ps.supabase.from('post_comments').select('id,post_id,user_id,parent_comment_id,body,created_at').in('post_id', postIds).order('created_at', { ascending: true }),
    ps.supabase.from('profiles').select('id,username,display_name,avatar_url').in('id', userIds)
  ]);
  for (const result of [mediaResult, likesResult, commentsResult, profilesResult]) if (result.error) throw result.error;
  const comments = commentsResult.data || [];
  const likeUserIds = (likesResult.data || []).map(l => l.user_id);
  const known = profilesResult.data || [];
  const missing = [...new Set(likeUserIds)].filter(id => !known.some(p => p.id === id));
  let likerProfiles = [];
  if (missing.length) { const r = await ps.supabase.from('profiles').select('id,username,display_name,avatar_url').in('id', missing); if (r.error) throw r.error; likerProfiles = r.data || []; }
  const ctx = await commentContext(comments, [...known, ...likerProfiles]);
  const mediaByPost = {};
  const mediaRows = mediaResult.data || [];
  if (mediaRows.length) {
    const signed = await ps.supabase.storage.from('user-media').createSignedUrls(mediaRows.map(item => item.storage_path), 3600);
    if (signed.error) throw signed.error;
    const urlByPath = Object.fromEntries((signed.data || []).map(entry => [entry.path, entry.signedUrl]));
    for (const item of mediaRows) (mediaByPost[item.post_id] ||= []).push({ ...item, url: urlByPath[item.storage_path] });
  }
  const likesByPost = {}, likersByPost = {}, commentsByPost = {};
  for (const like of likesResult.data || []) {
    const item = (likesByPost[like.post_id] ||= { count: 0, mine: false });
    item.count++;
    if (like.user_id === ps.currentUser.id) item.mine = true;
    (likersByPost[like.post_id] ||= []).push(ctx.profileById[like.user_id] || UNKNOWN(like.user_id));
  }
  for (const comment of comments) (commentsByPost[comment.post_id] ||= []).push(comment);
  let lastDay = prevDay;
  const out = [];
  for (const post of posts) {
    if (separators && dayKey(post.created_at) !== lastDay) { lastDay = dayKey(post.created_at); out.push(`<div class="day-sep"><span>${esc(dayLabel(post.created_at))}</span></div>`); }
    const author = ctx.profileById[post.user_id] || UNKNOWN(post.user_id);
    const mine = post.user_id === ps.currentUser.id;
    const media = mediaByPost[post.id] || [];
    const gallery = media.length ? `<div class="post-gallery photos-${Math.min(media.length, 3)}">${media.map((item, index) => `<button type="button" class="post-image-open photo" data-post-image="${esc(item.url)}" data-post-id="${post.id}" data-image-index="${index}" aria-label="Open image ${index + 1} of ${media.length}"><img src="${esc(item.url)}" alt="Post image ${index + 1}" loading="lazy"><span class="photo-caption">${esc(shortDate(post.created_at))}</span></button>`).join('')}</div>` : '';
    const like = likesByPost[post.id] || { count: 0, mine: false };
    const postComments = commentsByPost[post.id] || [];
    const edited = post.updated_at && new Date(post.updated_at) - new Date(post.created_at) > 60000;
    out.push(`<article class="post-card" data-post-card="${post.id}"><div class="post-card-head">${profileLink(author)}<div class="post-head-meta"><span class="post-meta" data-post-time>${esc(timeLabel(post.created_at))}${edited ? ' · edited' : ''}</span><span class="post-visibility" data-post-visibility>${esc(post.visibility)}</span></div><div class="post-tools">${mine ? `<button type="button" class="text-button" data-edit-post="${post.id}">${icon('edit')}<span>Edit</span></button>` : ''}${allowDelete && mine ? `<button type="button" class="text-button" data-delete-post="${post.id}">${icon('trash')}<span>Delete</span></button>` : ''}${!mine ? `<button type="button" class="text-button report-link" data-report-user="${post.user_id}" data-report-post="${post.id}">Report</button>` : ''}</div></div>${post.body ? `<p class="post-body">${esc(post.body)}</p>` : ''}${mine ? `<form class="post-edit-form" data-edit-post-form="${post.id}" data-has-media="${media.length ? '1' : '0'}" hidden><label class="sr-only" for="edit-post-${post.id}">Edit post</label><textarea id="edit-post-${post.id}" name="body" maxlength="10000" rows="4">${esc(post.body || '')}</textarea><label>Who can see this?<select name="visibility">${[['public', 'Public'], ['friends', 'Friends only'], ['private', 'Private']].map(([v, l]) => `<option value="${v}"${post.visibility === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label><div class="form-actions"><button class="button primary" type="submit">Save changes</button><button class="button" type="button" data-cancel-edit-post="${post.id}">Cancel</button></div></form>` : ''}${gallery}<div class="post-engagement"><button type="button" class="text-button like-button${like.mine ? ' liked' : ''}" data-toggle-like="${post.id}" aria-pressed="${like.mine}">${icon('heart')}<span class="like-label">${likeLabel(like.mine)}</span></button><button type="button" class="text-button likes-count" data-show-likes="${post.id}" data-like-count="${like.count}" ${like.count ? '' : 'disabled'}>${like.count} ${like.count === 1 ? 'like' : 'likes'}</button><span class="post-meta" data-comment-count>${countText(postComments.length)}</span></div><div class="post-likers" data-likers="${post.id}" hidden>${(likersByPost[post.id] || []).map(person => profileLink(person)).join('')}</div><div class="post-comments"><div class="comment-list">${commentListMarkup(postComments, ctx)}</div><form class="comment-form" data-comment-form="${post.id}"><input name="body" maxlength="2000" placeholder="Write a comment…" required><button class="button" type="submit">Comment</button></form></div></article>`);
  }
  if (separators && ps.feedContext) ps.feedContext.lastDay = lastDay;
  return out.join('');
}
export async function buildPostCards(posts, options = {}) {
  if (!posts?.length) return options.emptyText === '' ? '' : empty(options.emptyText || 'No posts to show yet.');
  return `<div class="post-feed">${await buildPostItems(posts, options)}</div>`;
}
export function openPostImage(button) {
  const gallery = button.closest('.post-gallery');
  const images = [...(gallery?.querySelectorAll('[data-post-image]') || [])].map(el => el.dataset.postImage);
  if (images.length) openImageViewer(images, Number(button.dataset.imageIndex) || 0);
  else if (button.dataset.postImage) openImageViewer([button.dataset.postImage]);
}

// --- Likes (the page is never reloaded) ---------------------------------
export async function togglePostLike(postId) {
  const button = $(`[data-toggle-like="${postId}"]`);
  if (!button || button.disabled) return;
  button.disabled = true;
  const existing = await ps.supabase.from('post_likes').select('post_id').eq('post_id', postId).eq('user_id', ps.currentUser.id).maybeSingle();
  if (existing.error) { button.disabled = false; return toast(existing.error.message); }
  const result = existing.data
    ? await ps.supabase.from('post_likes').delete().eq('post_id', postId).eq('user_id', ps.currentUser.id)
    : await ps.supabase.from('post_likes').insert({ post_id: postId, user_id: ps.currentUser.id });
  if (result.error) { button.disabled = false; return toast(result.error.message); }
  const liked = !existing.data;
  button.classList.toggle('liked', liked);
  button.setAttribute('aria-pressed', String(liked));
  $('.like-label', button).textContent = likeLabel(liked);
  button.disabled = false;
  const countButton = $(`[data-show-likes="${postId}"]`);
  if (countButton) {
    const count = Math.max(0, Number(countButton.dataset.likeCount || 0) + (liked ? 1 : -1));
    countButton.dataset.likeCount = String(count);
    countButton.textContent = `${count} ${count === 1 ? 'like' : 'likes'}`;
    countButton.disabled = count === 0;
  }
}
export async function toggleCommentLike(commentId) {
  const button = $(`[data-toggle-comment-like="${commentId}"]`);
  if (!button || button.disabled) return;
  button.disabled = true;
  const existing = await ps.supabase.from('post_comment_likes').select('comment_id').eq('comment_id', commentId).eq('user_id', ps.currentUser.id).maybeSingle();
  if (existing.error) { button.disabled = false; return toast(existing.error.message); }
  const result = existing.data
    ? await ps.supabase.from('post_comment_likes').delete().eq('comment_id', commentId).eq('user_id', ps.currentUser.id)
    : await ps.supabase.from('post_comment_likes').insert({ comment_id: commentId, user_id: ps.currentUser.id });
  if (result.error) { button.disabled = false; return toast(result.error.message); }
  const liked = !existing.data;
  button.classList.toggle('liked', liked);
  button.setAttribute('aria-pressed', String(liked));
  const count = $(`[data-comment-like-count="${commentId}"]`);
  const next = Math.max(0, Number(count?.textContent || 0) + (liked ? 1 : -1));
  if (count) count.textContent = next ? String(next) : '';
  $('.like-label', button).textContent = likeLabel(liked);
  button.disabled = false;
}

// --- Comment and post edits (each one updates only its own piece of the page) ---
export async function submitPostComment(form) {
  const postId = form.dataset.commentForm || form.dataset.postId;
  const parentId = form.dataset.replyForm || null;
  const body = String(new FormData(form).get('body') || '').trim();
  if (!body) return;
  setBusy(form, true, '…');
  const { error } = await ps.supabase.from('post_comments').insert({ post_id: postId, user_id: ps.currentUser.id, parent_comment_id: parentId, body });
  setBusy(form, false);
  if (error) return toast(error.message);
  form.reset();
  if (parentId) form.hidden = true;
  await refreshPostComments(postId);
}
export async function submitEditComment(form) {
  const id = form.dataset.editCommentForm;
  const body = String(new FormData(form).get('body') || '').trim();
  if (!body) return;
  const { error } = await ps.supabase.from('post_comments').update({ body, updated_at: new Date().toISOString() }).eq('id', id).eq('user_id', ps.currentUser.id);
  if (error) return toast(error.message);
  await refreshPostComments(form.dataset.postId);
}
export async function deleteComment(button) {
  if (!confirm('Delete this comment?')) return;
  const { error } = await ps.supabase.from('post_comments').delete().eq('id', button.dataset.deleteComment).eq('user_id', ps.currentUser.id);
  if (error) return toast(error.message);
  await refreshPostComments(button.dataset.postId);
}
export async function submitEditPost(form) {
  const id = form.dataset.editPostForm;
  const fd = new FormData(form);
  const body = String(fd.get('body') || '').trim();
  const visibility = String(fd.get('visibility') || 'public');
  if (!body && form.dataset.hasMedia !== '1') return toast('A post needs some text or an image.');
  if (!['public', 'friends', 'private'].includes(visibility)) return toast('Choose who can see this post.');
  setBusy(form, true, 'Saving…');
  const { error } = await ps.supabase.from('posts').update({ body: body || null, visibility }).eq('id', id).eq('user_id', ps.currentUser.id);
  setBusy(form, false);
  if (error) return toast(error.message);
  const card = $(`[data-post-card="${id}"]`);
  if (card) {
    let text = $('.post-body', card);
    if (body) { if (!text) { text = document.createElement('p'); text.className = 'post-body'; form.before(text); } text.textContent = body; }
    else if (text) text.remove();
    $('[data-post-visibility]', card).textContent = visibility;
    const time = $('[data-post-time]', card);
    if (time && !time.textContent.includes('edited')) time.textContent += ' · edited';
  }
  form.hidden = true;
  toast('Post updated.');
}
export function deletePostCard(postId) {
  const card = $(`[data-post-card="${postId}"]`);
  if (!card) return;
  const before = card.previousElementSibling, after = card.nextElementSibling;
  card.remove();
  // A day divider with nothing under it is removed too.
  if (before?.classList.contains('day-sep') && (!after || after.classList.contains('day-sep'))) before.remove();
}

// --- Home ---------------------------------------------------------------
export function composerMarkup() {
  return `<form id="post-form" class="composer">${avatarMarkup(ps.currentProfile)}<div class="composer-main"><label class="sr-only" for="post-text">Write a post</label><textarea id="post-text" name="body" rows="2" maxlength="10000" placeholder="What’s on your mind?"></textarea><div id="post-image-preview" class="post-image-preview"></div><div class="composer-bar"><label class="icon-button attach" title="Add photos" aria-label="Add photos">${icon('image')}<input name="images" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden></label><select name="visibility" aria-label="Who can see this?"><option value="public">Public</option><option value="friends">Friends only</option><option value="private">Private</option></select><button class="button primary" type="submit">Post</button></div></div></form>`;
}
function greetingText() {
  const hour = new Date().getHours();
  const word = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return `${word}, ${esc((ps.currentProfile.display_name || '').trim().split(/\s+/)[0] || 'friend')}`;
}
export async function renderHome() {
  const [friendRows, followRows] = await Promise.all([
    ps.supabase.from('friendships').select('requester_id,addressee_id').eq('status', 'accepted').or(`requester_id.eq.${ps.currentUser.id},addressee_id.eq.${ps.currentUser.id}`),
    ps.supabase.from('follows').select('followed_id').eq('follower_id', ps.currentUser.id)
  ]);
  if (friendRows.error) throw friendRows.error;
  if (followRows.error) throw followRows.error;
  const feedIds = [...new Set([ps.currentUser.id, ...(friendRows.data || []).map(f => f.requester_id === ps.currentUser.id ? f.addressee_id : f.requester_id), ...(followRows.data || []).map(f => f.followed_id)])];
  const { data: posts, error } = await ps.supabase.from('posts').select('id,user_id,body,visibility,created_at,updated_at').in('user_id', feedIds).order('created_at', { ascending: false }).range(0, PAGE_SIZE - 1);
  if (error) throw error;
  ps.feedContext = { kind: 'home', ids: feedIds, offset: (posts || []).length, lastDay: null };
  const feed = (posts || []).length
    ? `<div class="post-feed">${await buildPostItems(posts, { separators: true })}</div>${loadMoreMarkup(posts.length)}`
    : `<div class="empty-card"><p>Nothing here yet.</p><p class="muted">Write your first post above, or find people to follow.</p><button class="button" type="button" data-view="people">Find people</button></div>`;
  dom.viewContainer.classList.add('home-view');
  dom.viewContainer.innerHTML = `<div class="greeting"><p class="date-line">${esc(new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))}</p><h1>${greetingText()}</h1></div>${composerMarkup()}<div id="feed">${feed}</div>`;
}
// Loads older posts under the ones already shown (used by "Load more").
export async function loadMorePosts(button) {
  const ctx = ps.feedContext;
  if (!ctx) return;
  button.disabled = true; button.textContent = 'Loading…';
  try {
    const { data: more, error } = await ps.supabase.from('posts').select('id,user_id,body,visibility,created_at,updated_at').in('user_id', ctx.ids).order('created_at', { ascending: false }).range(ctx.offset, ctx.offset + PAGE_SIZE - 1);
    if (error) throw error;
    const rows = more || [];
    const feed = $('.post-feed');
    if (rows.length && feed) feed.insertAdjacentHTML('beforeend', await buildPostItems(rows, { allowDelete: ctx.kind === 'mine', separators: ctx.kind === 'home', prevDay: ctx.lastDay }));
    ctx.offset += rows.length;
    if (rows.length < PAGE_SIZE) button.parentElement.remove(); else { button.disabled = false; button.textContent = 'Load more posts'; }
  } catch (error) { toast(error?.message || 'Could not load more.'); button.disabled = false; button.textContent = 'Load more posts'; }
}
export async function submitPost(form) {
  const fd = new FormData(form);
  const body = String(fd.get('body') || '').trim();
  let files = [...(form.querySelector('[name="images"]')?.files || [])];
  if (!body && !files.length) return toast('Write something or choose at least one image.');
  if (files.length > 5) return toast('You can add up to 5 images to one post.');
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  for (const file of files) if (!allowed.includes(file.type)) return toast('Use JPG, PNG, WEBP or GIF images.');
  setBusy(form, true, 'Preparing…');
  files = await Promise.all(files.map(file => prepareImage(file)));
  setBusy(form, false);
  for (const file of files) if (file.size > 10 * 1024 * 1024) return toast('Each image must be 10 MB or smaller.');
  setBusy(form, true, 'Posting…');
  let postId = null;
  const uploaded = [];
  try {
    const inserted = await ps.supabase.from('posts').insert({ user_id: ps.currentUser.id, body: body || null, visibility: fd.get('visibility') }).select('id').single();
    if (inserted.error) throw inserted.error;
    postId = inserted.data.id;
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const extension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' })[file.type];
      const path = `${ps.currentUser.id}/posts/${postId}/${crypto.randomUUID()}.${extension}`;
      const upload = await ps.supabase.storage.from('user-media').upload(path, file, { upsert: false, contentType: file.type, cacheControl: '3600' });
      if (upload.error) throw upload.error;
      uploaded.push(path);
      const saved = await ps.supabase.from('post_media').insert({ post_id: postId, user_id: ps.currentUser.id, storage_path: path, mime_type: file.type, file_size: file.size, position: index });
      if (saved.error) throw saved.error;
    }
    toast('Posted.');
    form.reset();
    $('#post-image-preview', form).innerHTML = '';
    // Add the new post to the top of the feed without reloading the page.
    const feed = $('.post-feed');
    const created = await ps.supabase.from('posts').select('id,user_id,body,visibility,created_at,updated_at').eq('id', postId).single();
    if (feed && !created.error) {
      const first = feed.firstElementChild;
      const hasToday = first?.classList.contains('day-sep') && first.textContent.trim() === 'Today';
      const html = await buildPostItems([created.data]);
      if (hasToday) first.insertAdjacentHTML('afterend', html);
      else feed.insertAdjacentHTML('afterbegin', `<div class="day-sep"><span>Today</span></div>${html}`);
      if (ps.feedContext) ps.feedContext.offset++;
    } else if (!created.error) await renderHome();
  } catch (error) {
    if (uploaded.length) await ps.supabase.storage.from('user-media').remove(uploaded);
    if (postId) await ps.supabase.from('posts').delete().eq('id', postId).eq('user_id', ps.currentUser.id);
    throw error;
  } finally { setBusy(form, false); }
}
