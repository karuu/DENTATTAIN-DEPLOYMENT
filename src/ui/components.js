/**
 * Small shared presentational helpers (pills, alerts, headings, avatars).
 */
import { riskOf } from '../analytics/client.js';
import { ORIGIN } from '../config/constants.js';
import { esc, fmtClock, initials } from '../core/utils.js';
import { icon } from './icons.js';
import { cv, levelToken } from './palette.js';

export const riskPill = (a, pulse) => { const r = riskOf(a); return '<span class="pill ' + r.level + (pulse && r.level === 'High' ? ' pulse' : '') + '">' + r.level.toUpperCase() + ' ' + r.pct + '%</span>'; };

export const statusTag = (s) => '<span class="st ' + esc(s) + '">' + esc(s) + '</span>';

export const errMsg = (m) => m ? '<span class="err" role="alert">' + icon('warn', 14) + esc(m) + '</span>' : '';

export const alertBox = (kind, html, ic) => '<div class="alert ' + kind + '" role="' + (kind === 'error' ? 'alert' : 'status') + '">' + icon(ic || (kind === 'ok' ? 'checkCircle' : kind === 'info' ? 'info' : 'warn'), 18) + '<div>' + html + '</div></div>';

export const starsRO = (n) => '<span class="stars-ro" aria-label="' + n + ' out of 5 stars">' + '★★★★★'.slice(0, n) + '<span class="off">' + '★★★★★'.slice(0, 5 - n) + '</span></span>';

export const pageHead = (title, sub, actions, eyebrow) => '<div class="page-head"><div class="titles">' + (eyebrow ? '<span class="eyebrow">' + eyebrow + '</span>' : '') + '<h1>' + title + '</h1>' + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</div>' + (actions ? '<div class="row wrap">' + actions + '</div>' : '') + '</div>';

export const dAvatar = (d, cls) => '<span class="avatar' + (cls ? ' ' + cls : '') + '" style="background:linear-gradient(135deg,' + cv(d.color) + ',var(--bg-tertiary))">' + initials(d.name) + '</span>';

export const levelColor = levelToken;

export const originBadge = (o) => { const x = ORIGIN[o.channel] || [o.channel, 'gray']; return '<span class="pill ' + x[1] + '">[' + esc(x[0]) + ']</span>'; };

export const countdownEl = (exp) => '<span class="countdown' + (exp - Date.now() < 6 * 3600e3 ? ' low' : '') + '" data-countdown="' + exp + '">' + fmtClock(exp - Date.now()) + '</span>';
