import type {
  KhanAcademyNotification,
  BaseNotification,
  ResponseFeedbackNotification,
  ProgramFeedbackNotification,
  AvatarNotification,
  GroupedBadgeNotification,
  BadgeNotification,
  ModeratorNotification,
  InfoNotification,
  AssignmentCreatedNotification,
  AssignmentDueDateNotification,
  CourseMasteryGoalCreatedNotification,
  ThreadCreatedNotification,
  CoachRequestNotification,
  CoachRequestAcceptedNotification,
  UnitMasteryGoalCreatedNotification,
  UnitMasteryDueDateCreatedNotification,
  CourseMasteryDueDateCreatedNotification,
  MasteryGoalDueDateApproachingCreatedNotification,
} from '../types/notification';
import { parseMarkdown, escapeHtml } from './markdown';
import { formatBadgeList, timeSince } from './formatters';

const KA_ORIGIN = 'https://www.khanacademy.org';

function stripBidi(s: string): string {
  return s.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '');
}

function safeText(s: string | null | undefined): string {
  return escapeHtml(stripBidi(s ?? ''));
}

function ifUrl(url: string | null | undefined, text: string): string | null {
  return url ? text : null;
}

function localAsset(path: string): string {
  return typeof chrome !== 'undefined' && chrome.runtime ? chrome.runtime.getURL(path) : path;
}

function resolveIcon(...sources: (string | null | undefined)[]): string {
  for (const src of sources) {
    if (src && (src.startsWith('https://') || src.startsWith('//'))) return src;
  }
  return localAsset('48.png');
}

function baseWrapper(notification: BaseNotification, header: string, content: string): string {
  const classes = ['notification'];
  if (notification.brandNew) classes.push('notification--new');
  return `<li class="${classes.join(' ')}">${header}<div class="notification-body">${content}</div></li>`;
}

function headerTemplate(
  iconSrc: string,
  nickname: string,
  nicknameUrl: string | null,
  link: string | null,
  linkText: string | null,
  date: string,
  flagged = false,
): string {
  const nameHtml = nicknameUrl
    ? `<a class="notification-nickname" href="${escapeHtml(nicknameUrl)}" target="_blank">${safeText(nickname)}</a>`
    : `<h3 class="notification-nickname">${safeText(nickname)}</h3>`;

  let linkHtml = '';
  if (linkText) {
    linkHtml = link
      ? `<a class="notification-link" href="${escapeHtml(KA_ORIGIN + link)}" target="_blank">${linkText}</a>`
      : `<span class="notification-link">${linkText}</span>`;
  }

  return `
    <div class="notification-header">
      <img class="notification-avatar" src="${escapeHtml(iconSrc)}">
      ${nameHtml}
      ${linkHtml}
      ${flagged ? `<span class="notification-flag" title="This content was flagged">⚑ Flagged</span>` : ''}
      <span class="notification-date">${timeSince(new Date(date))} ago</span>
    </div>`;
}

function extractKaid(url: string): string | null {
  if (!url) return null;
  try {
    const encodedKey = url.match(/[?&]qa_expand_key=([^&]+)/)?.[1];
    if (!encodedKey) return null;
    const key = decodeURIComponent(encodedKey);
    let base64 = key.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4 !== 0) {
      base64 += '=';
    }
    return atob(base64).match(/kaid_\d+/)?.[0] ?? null;
  } catch {
    return null;
  }
}

function replyButton(url: string, typename: string, feedbackType: string): string {
  if (!url) return '';
  return `
  <div class="notification-actions">
      <button class="notification-btn add-listeners"
        data-url="${escapeHtml(url)}"
        data-typename="${escapeHtml(typename)}"
        data-feedbacktype="${escapeHtml(feedbackType)}">Reply</button>
    </div>`;
}

function buildResponseFeedback(n: ResponseFeedbackNotification): string {
  const actionText =
    n.feedbackType === 'REPLY'
      ? 'added a comment'
      : n.feedbackType === 'ANSWER'
        ? 'answered a question'
        : n.feedbackType === 'QUESTION'
          ? 'asked a question'
          : 'left feedback';
  const kaid = extractKaid(n.url);
  const header = headerTemplate(
    resolveIcon(n.authorAvatarUrl),
    n.authorNickname,
    kaid ? `${KA_ORIGIN}/profile/${kaid}` : null,
    n.url || null,
    n.focusTranslatedTitle ? `${actionText} on ${safeText(n.focusTranslatedTitle)}` : actionText,
    n.date,
  );
  const content = `<p class="notification-content">${n.content ? parseMarkdown(n.content) : ''}</p>${replyButton(n.url, 'ResponseFeedbackNotification', n.feedbackType)}`;
  return baseWrapper(n, header, content);
}

function buildProgramFeedback(n: ProgramFeedbackNotification): string {
  const actionText = n.feedbackType === 'COMMENT' ? 'commented' : 'asked a question';
  const kaid = extractKaid(n.url);
  const header = headerTemplate(
    resolveIcon(n.authorAvatarSrc),
    n.authorNickname,
    kaid ? `${KA_ORIGIN}/profile/${kaid}` : null,
    n.url || null,
    `${actionText} on ${safeText(n.translatedScratchpadTitle)}`,
    n.date,
  );
  const content = `
    <p class="notification-content">${parseMarkdown(n.content)}</p>${replyButton(n.url, 'ProgramFeedbackNotification', n.feedbackType)}`;
  return baseWrapper(n, header, content);
}

function buildAvatar(n: AvatarNotification): string {
  const header = headerTemplate(
    n.thumbnailSrc.startsWith('https://cdn.kastatic.org/')
      ? n.thumbnailSrc
      : 'https://cdn.kastatic.org' + n.thumbnailSrc,
    'KA Avatars',
    null,
    n.url || null,
    ifUrl(n.url, 'use avatar'),
    n.date,
  );
  const content = `<p class="notification-content">You unlocked <b>${safeText(n.name)}</b>!</p>`;
  return baseWrapper(n, header, content);
}

function buildGroupedBadge(n: GroupedBadgeNotification): string {
  const byName = new Map<string, { description: string; icon: string; count: number }>();
  for (const entry of n.badgeNotifications ?? []) {
    const badge = entry?.badge;
    if (!badge) continue;
    const existing = byName.get(badge.name);
    if (existing) {
      existing.count++;
    } else {
      byName.set(badge.name, {
        description: badge.description,
        icon: badge.icons?.compactUrl,
        count: 1,
      });
    }
  }
  const unique = [...byName.values()];

  const header = headerTemplate(
    resolveIcon(unique[0]?.icon),
    'KA Badges',
    null,
    n.url || null,
    ifUrl(n.url, 'view badges'),
    n.date,
  );
  const descriptions = unique.map(
    b => `<b>${safeText(b.count > 1 ? `${b.description} ×${b.count}` : b.description)}</b>`,
  );
  const content = `<p class="notification-content">You earned ${formatBadgeList(descriptions)}. Congratulations!</p>`;
  return baseWrapper(n, header, content);
}

function buildBadge(n: BadgeNotification): string {
  const badgeUrl = n.url || n.badge?.relativeUrl || null;
  const header = headerTemplate(
    resolveIcon(n.badge?.icons?.compactUrl),
    'KA Badges',
    null,
    badgeUrl,
    ifUrl(badgeUrl, 'view badge'),
    n.date,
  );
  const content = `<p class="notification-content">You earned <b>${safeText(n.badge.description)}</b>! <i>${safeText(n.badge.fullDescription)}</i></p>`;
  return baseWrapper(n, header, content);
}

function buildModeration(n: ModeratorNotification): string {
  const header = headerTemplate(
    localAsset('guardian.png'),
    'KA Guardian',
    null,
    null,
    null,
    n.date,
  );
  const content = `<p class="notification-content">${parseMarkdown(n.text)}</p>`;
  return baseWrapper(n, header, content);
}

function buildInfo(n: InfoNotification): string {
  const header = headerTemplate(resolveIcon(), 'KA Info', null, null, null, n.date);
  const content = `<p class="notification-content">${safeText(n.notificationType)}</p>`;
  return baseWrapper(n, header, content);
}

function buildThreadCreated(n: ThreadCreatedNotification): string {
  const nickname = n.coachee?.nickname ?? '';
  const actor = n.coachee ? safeText(nickname) : 'Someone';
  const header = headerTemplate(
    resolveIcon(),
    nickname,
    null,
    n.url || null,
    ifUrl(n.url, 'view thread'),
    n.date,
    n.flagged,
  );
  const content = `<p class="notification-content">${actor} started a new discussion thread.</p>`;
  return baseWrapper(n, header, content);
}

function buildAssignmentCreated(n: AssignmentCreatedNotification): string {
  const header = headerTemplate(
    resolveIcon(n.curationNodeIconURL),
    'Assignments',
    null,
    n.url || null,
    ifUrl(n.url, 'view assignment'),
    n.date,
  );
  const content = `<p class="notification-content">New assignment: <b>${safeText(n.contentTitle)}</b> in <i>${safeText(n.className)}</i>.</p>`;
  return baseWrapper(n, header, content);
}

function buildAssignmentDueDate(n: AssignmentDueDateNotification): string {
  const header = headerTemplate(
    resolveIcon(n.curationNodeIconURL),
    'Assignments',
    null,
    n.url || null,
    ifUrl(n.url, 'view details'),
    n.date,
  );
  const content = `<p class="notification-content">You have ${n.numAssignments ?? 1} assignment(s) due <b>${new Date(n.dueDate).toLocaleDateString()}</b>: ${safeText(n.contentTitle)}.</p>`;
  return baseWrapper(n, header, content);
}

function buildCourseMasteryGoalCreated(n: CourseMasteryGoalCreatedNotification): string {
  const header = headerTemplate(
    resolveIcon(n.curationNodeIconURL),
    'Mastery Goals',
    null,
    n.url || null,
    ifUrl(n.url, 'view goal'),
    n.date,
  );
  const content = `<p class="notification-content">You set a mastery goal for <b>${safeText(n.curationNodeTranslatedTitle)}</b> (${n.masteryPercentage}% target).</p>`;
  return baseWrapper(n, header, content);
}

function buildCoachRequest(n: CoachRequestNotification): string {
  const header = headerTemplate(
    resolveIcon(),
    n.coach.nickname,
    null,
    n.url || null,
    ifUrl(n.url, 'view request'),
    n.date,
  );
  const content = `<p class="notification-content">${n.coachIsParent ? 'A parent' : 'A coach'} requested to coach you.</p>`;
  return baseWrapper(n, header, content);
}

function buildCoachRequestAccepted(n: CoachRequestAcceptedNotification): string {
  const header = headerTemplate(
    resolveIcon(n.classroom?.topics?.iconUrl),
    'Coaching',
    null,
    n.url || null,
    ifUrl(n.url, 'view details'),
    n.date,
  );
  const studentName = n.student?.nickname ?? n.student?.email ?? 'a student';
  const className = n.classroom?.name;
  const respond = n.url
    ? `
    <div class="notification-actions">
      <a class="notification-btn" href="${escapeHtml(KA_ORIGIN + n.url)}" target="_blank">Respond</a>
    </div>`
    : '';
  const content = `<p class="notification-content">Coach request accepted by <b>${safeText(studentName)}</b>.
    ${className ? `Class: <i>${safeText(className)}</i>.` : ''}</p>${respond}`;
  return baseWrapper(n, header, content);
}

function buildUnitMasteryGoalCreated(n: UnitMasteryGoalCreatedNotification): string {
  const coachName = n.classroomInfo?.coach?.nickname ?? 'Your coach';
  const header = headerTemplate(
    resolveIcon(n.unit?.iconUrl ?? n.unit?.parent?.iconUrl),
    'Mastery Goal',
    null,
    n.url || null,
    ifUrl(n.url, 'view goal'),
    n.date,
  );
  const content = `<p class="notification-content">${safeText(coachName)} created a mastery goal for ${n.numAssignmentsCount} assignment(s).</p>`;
  return baseWrapper(n, header, content);
}

function buildMasteryDueDateCreated(
  n: UnitMasteryDueDateCreatedNotification | CourseMasteryDueDateCreatedNotification,
): string {
  const isUnit = n.__typename === 'UnitMasteryDueDateCreatedNotification';
  const label = isUnit ? 'Unit Mastery' : 'Course Mastery';
  const source = n.__typename === 'UnitMasteryDueDateCreatedNotification' ? n.unit : n.course;
  const header = headerTemplate(
    resolveIcon(source?.iconUrl),
    `${label} Due Date`,
    null,
    n.url || null,
    ifUrl(n.url, 'view details'),
    n.date,
  );
  const content = `<p class="notification-content"><b>${safeText(source?.translatedStandaloneTitle)}</b> ${label.toLowerCase()} goal due <b>${new Date(n.dueDate).toLocaleDateString()}</b>.</p>`;
  return baseWrapper(n, header, content);
}

function buildMasteryGoalDueDateApproaching(
  n: MasteryGoalDueDateApproachingCreatedNotification,
): string {
  const header = headerTemplate(
    resolveIcon(),
    'Mastery Goal',
    null,
    n.url || null,
    ifUrl(n.url, 'view goal'),
    n.date,
  );
  const viewGoal = n.url
    ? `
  <div class="notification-actions">
      <a class="notification-btn" href="${escapeHtml(KA_ORIGIN + n.url)}" target="_blank">View Goal</a>
    </div>`
    : '';
  const content = `<p class="notification-content">Your mastery goal due date is approaching!</p>${viewGoal}`;
  return baseWrapper(n, header, content);
}

export function createNotificationString(n: KhanAcademyNotification): string {
  if (isResponseFeedbackNotification(n)) return buildResponseFeedback(n);
  if (isProgramFeedbackNotification(n)) return buildProgramFeedback(n);
  if (isAvatarNotification(n)) return buildAvatar(n);
  if (isGroupedBadgeNotification(n)) return buildGroupedBadge(n);
  if (isBadgeNotification(n)) return buildBadge(n);
  if (isModerationNotification(n)) return buildModeration(n);
  if (isInfoNotification(n)) return buildInfo(n);
  if (isThreadCreatedNotification(n)) return buildThreadCreated(n);
  if (isAssignmentCreatedNotification(n)) return buildAssignmentCreated(n);
  if (isAssignmentDueDateNotification(n)) return buildAssignmentDueDate(n);
  if (isCourseMasteryGoalCreatedNotification(n)) return buildCourseMasteryGoalCreated(n);
  if (isCoachRequestNotification(n)) return buildCoachRequest(n);
  if (isCoachRequestAcceptedNotification(n)) return buildCoachRequestAccepted(n);
  if (isUnitMasteryGoalCreatedNotification(n)) return buildUnitMasteryGoalCreated(n);
  if (isUnitMasteryDueDateCreatedNotification(n)) return buildMasteryDueDateCreated(n);
  if (isCourseMasteryDueDateCreatedNotification(n)) return buildMasteryDueDateCreated(n);
  if (isMasteryGoalDueDateApproachingCreatedNotification(n))
    return buildMasteryGoalDueDateApproaching(n);
  const fallback: BaseNotification = n;
  console.warn(`Unsupported notification type: ${fallback.__typename}`);
  return baseWrapper(
    fallback,
    headerTemplate(resolveIcon(), 'Unknown', null, null, null, fallback.date),
    `<pre>${escapeHtml(JSON.stringify(fallback, null, 2))}</pre>`,
  );
}

function isResponseFeedbackNotification(
  n: KhanAcademyNotification,
): n is ResponseFeedbackNotification {
  return n.__typename === 'ResponseFeedbackNotification';
}
function isProgramFeedbackNotification(
  n: KhanAcademyNotification,
): n is ProgramFeedbackNotification {
  return n.__typename === 'ProgramFeedbackNotification';
}
function isAvatarNotification(n: KhanAcademyNotification): n is AvatarNotification {
  return n.__typename === 'AvatarNotification';
}
function isGroupedBadgeNotification(n: KhanAcademyNotification): n is GroupedBadgeNotification {
  return n.__typename === 'GroupedBadgeNotification';
}
function isBadgeNotification(n: KhanAcademyNotification): n is BadgeNotification {
  return n.__typename === 'BadgeNotification';
}
function isModerationNotification(n: KhanAcademyNotification): n is ModeratorNotification {
  return n.__typename === 'ModeratorNotification';
}
function isInfoNotification(n: KhanAcademyNotification): n is InfoNotification {
  return n.__typename === 'InfoNotification';
}
function isThreadCreatedNotification(n: KhanAcademyNotification): n is ThreadCreatedNotification {
  return n.__typename === 'ThreadCreatedNotification';
}
function isAssignmentCreatedNotification(
  n: KhanAcademyNotification,
): n is AssignmentCreatedNotification {
  return n.__typename === 'AssignmentCreatedNotification';
}
function isAssignmentDueDateNotification(
  n: KhanAcademyNotification,
): n is AssignmentDueDateNotification {
  return n.__typename === 'AssignmentDueDateNotification';
}
function isCourseMasteryGoalCreatedNotification(
  n: KhanAcademyNotification,
): n is CourseMasteryGoalCreatedNotification {
  return n.__typename === 'CourseMasteryGoalCreatedNotification';
}
function isCoachRequestNotification(n: KhanAcademyNotification): n is CoachRequestNotification {
  return n.__typename === 'CoachRequestNotification';
}
function isCoachRequestAcceptedNotification(
  n: KhanAcademyNotification,
): n is CoachRequestAcceptedNotification {
  return n.__typename === 'CoachRequestAcceptedNotification';
}
function isUnitMasteryGoalCreatedNotification(
  n: KhanAcademyNotification,
): n is UnitMasteryGoalCreatedNotification {
  return n.__typename === 'UnitMasteryGoalCreatedNotification';
}
function isUnitMasteryDueDateCreatedNotification(
  n: KhanAcademyNotification,
): n is UnitMasteryDueDateCreatedNotification {
  return n.__typename === 'UnitMasteryDueDateCreatedNotification';
}
function isCourseMasteryDueDateCreatedNotification(
  n: KhanAcademyNotification,
): n is CourseMasteryDueDateCreatedNotification {
  return n.__typename === 'CourseMasteryDueDateCreatedNotification';
}
function isMasteryGoalDueDateApproachingCreatedNotification(
  n: KhanAcademyNotification,
): n is MasteryGoalDueDateApproachingCreatedNotification {
  return n.__typename === 'MasteryGoalDueDateApproachingCreatedNotification';
}
