/**
 * Staff patient directory.
 */
import { stats } from '../analytics/client.js';
import { ui } from '../app/state.js';
import { condLabel } from '../config/constants.js';
import { esc, fmtDate, fmtTime, todayISO } from '../core/utils.js';
import { isMinor, patientAge } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { pageHead } from '../ui/components.js';
import { icon } from '../ui/icons.js';

export function viewPatients() {
  const q = ui.pat.q.trim().toLowerCase(); const S = stats(); const t = todayISO();
  const list = DB.patients.filter((p) => !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q) || p.phone.replace(/\s/g, '').includes(q.replace(/\s/g, '')) || p.email.includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  let html = pageHead('Patients', DB.patients.length + ' registered', '<button class="btn primary" data-a="modal" data-m="addPatient">' + icon('plus', 16) + 'Add patient</button>', 'Registry');
  html += '<section class="card col"><div class="search" style="max-width:420px">' + icon('search', 17) + '<input id="pt-q" class="input" type="search" placeholder="Search name, PT code, mobile or email" value="' + esc(ui.pat.q) + '" data-in="patQ" aria-label="Search patients"></div></section>';
  html += '<section class="card flush"><div class="table-wrap"><table class="tbl"><thead><tr><th>Patient</th><th>Age</th><th>Contact</th><th>Attendance</th><th>History</th><th>Next visit</th><th>Flags</th></tr></thead><tbody>' +
    list.map((p) => {
      const s = S[p.id]; const att = s.visits ? Math.round(s.attended / s.visits * 100) : null;
      const nx = DB.appts.filter((a) => a.patientId === p.id && a.date >= t && (a.status === 'Pending' || a.status === 'Confirmed')).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
      return '<tr class="clickable" data-a="openPatient" data-id="' + p.id + '" tabindex="0"><td><b>' + esc(p.name) + '</b><div class="xs faint mono">' + p.code + '</div></td><td class="mono">' + patientAge(p) + '</td><td class="small">' + esc(p.phone) + '<div class="muted">' + esc(p.email) + '</div></td>' +
        '<td>' + (att === null ? '<span class="muted small">New</span>' : '<b class="mono" style="color:' + (att >= 85 ? 'var(--lo)' : att >= 70 ? 'var(--md)' : 'var(--hi)') + '">' + att + '%</b><div class="xs muted">' + s.attended + ' of ' + s.visits + '</div>') + '</td><td><div class="dots" aria-label="Last visits">' + s.dots.slice(-8).map((d) => '<i class="' + d + '"></i>').join('') + '</div></td>' +
        '<td class="small nowrap">' + (nx ? fmtDate(nx.date) + '<div class="muted mono">' + fmtTime(nx.time) + '</div>' : '<span class="muted">—</span>') + '</td>' +
        '<td><div class="row gap-4 wrap">' + (isMinor(p) ? '<span class="pill violet">MINOR</span>' : '') + (p.medical && p.medical.conditions.length ? '<span class="pill Medium" title="' + esc(p.medical.conditions.map(condLabel).join(', ')) + '">MED ' + p.medical.conditions.length + '</span>' : '') + (p.smsConsent ? '<span class="pill Low">SMS</span>' : '<span class="pill gray">EMAIL</span>') + (p.dpaConsent ? '<span class="pill info">RA 10173</span>' : '<span class="pill High">NO CONSENT</span>') + '</div></td></tr>';
    }).join('') + '</tbody></table></div>' + (list.length ? '' : '<div class="empty">No patients match “' + esc(ui.pat.q) + '”.</div>') +
    '<div class="row small muted" style="padding:12px 20px;gap:16px"><span class="row gap-6"><span class="dots"><i class="a"></i></span>Attended</span><span class="row gap-6"><span class="dots"><i class="n"></i></span>No-show</span><span class="row gap-6"><span class="dots"><i class="c"></i></span>Cancelled</span></div></section>';
  return html;
}
