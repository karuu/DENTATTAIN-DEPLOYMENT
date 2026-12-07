/**
 * Deterministic demo dataset. Dates are relative to today so the demo always looks current.
 * Accounts carry PBKDF2 password hashes only; demo credentials are documented in README.md.
 */
import { DENT_CATS, SEED_SERVICES, VERSION } from '../config/constants.js';
import { addDays, clamp, dow, mulberry32, sum, toMin, todayISO } from '../core/utils.js';
import { slotTimesFor } from '../domain/scheduling.js';
import { seedAccounts } from './seed-accounts.js';

export function seed() {
  const rng = mulberry32(20261028);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const today = todayISO();
  const nextWed = (() => { let d = addDays(today, 1); while (dow(d) !== 3) d = addDays(d, 1); return addDays(d, 7); })();
  const services = SEED_SERVICES.map((s) => Object.assign({}, s));

  const dentists = [
    { id: 'd1', name: 'Dr. Maria Santos', short: 'Dr. Santos', title: 'General & Restorative Dentistry', days: [1, 2, 4, 5, 6], start: '08:00', end: '17:00', satEnd: '12:00', cap: 12, cats: DENT_CATS.d1.slice(), leave: [], color: '#38BDF8' },
    { id: 'd2', name: 'Dr. Paolo Villanueva', short: 'Dr. Villanueva', title: 'Orthodontics & Oral Surgery', days: [1, 3, 4, 6], start: '09:00', end: '17:00', satEnd: '12:00', cap: 10, cats: DENT_CATS.d2.slice(), leave: [{ date: nextWed, reason: 'Continuing education seminar' }], color: '#E9CF9B' }
  ];
  // common case mix per chair (weighted by repetition)
  const MIX = { d1: ['srv-1', 'srv-1', 'srv-3', 'srv-3', 'srv-3', 'srv-6', 'srv-6', 'srv-10', 'srv-9', 'srv-16', 'srv-18', 'srv-2', 'srv-19', 'srv-4'],
    d2: ['srv-1', 'srv-13', 'srv-13', 'srv-13', 'srv-10', 'srv-9', 'srv-3', 'srv-18', 'srv-15', 'srv-11', 'srv-14', 'srv-2'] };
  const rules = { patientLeadHours: 24, staffLeadHours: 1, maxAdvanceDays: 60, maxActivePerPatient: 2, patientCancelHours: 24, highT: 60, medT: 30 };
  const holidays = [
    { date: '2026-11-01', name: "All Saints' Day" }, { date: '2026-11-02', name: "All Souls' Day" },
    { date: '2026-11-30', name: 'Bonifacio Day' }, { date: '2026-12-08', name: 'Feast of the Immaculate Conception' },
    { date: '2026-12-24', name: 'Christmas Eve' }, { date: '2026-12-25', name: 'Christmas Day' },
    { date: '2026-12-30', name: 'Rizal Day' }, { date: '2026-12-31', name: 'Last Day of the Year' },
    { date: '2027-01-01', name: "New Year's Day" }
  ];

  const NAMES = ['Jose Ramirez', 'Maria Santiago', 'Kristine Bautista', 'Ramon Aquino', 'Paolo Mendoza', 'Liza Fernandez', 'Mark Villareal', 'Angela Torres',
    'Carla Navarro', 'Diego Castillo', 'Enrico Dizon', 'Grace Uy', 'Allan Reyes', 'Omar Castro', 'Bea Lim', 'Rafael Gonzales', 'Joy Pascual', 'Miguel Ramos',
    'Andrea Soriano', 'Victor Salazar', 'Patricia Domingo', 'Noel Garcia', 'Camille de Leon', 'Ricardo Manalo', 'Hazel Tan', 'Jerome Villanueva', 'Nina Robles',
    'Arnel Cruz', 'Sofia Mercado', 'Dennis Ocampo', 'Rhea Valdez', 'Gabriel Santos', 'Lorna Aguilar', 'Ivan Morales', 'Trisha Javier', 'Benjie Flores'];
  const AREAS = [['Molino III, Bacoor', 1.2], ['Molino IV, Bacoor', 2.4], ['Molino VII, Bacoor', 3.1], ['Niog, Bacoor', 5.6], ['Talaba, Bacoor', 7.9],
    ['Anabu, Imus', 6.8], ['Bucandala, Imus', 9.2], ['Salitran, Dasmariñas', 12.5], ['Paliparan, Dasmariñas', 17.3], ['Las Piñas City', 11.4]];
  const MINOR = 34; // Trisha Javier: demo minor account (guardian verification flow)
  const patients = NAMES.map((name, i) => {
    const first = name.split(' ')[0];
    const area = pick(AREAS);
    const age = i === 0 ? 34 : i === MINOR ? 15 : Math.round(16 + rng() * 56);
    const prop = i === 0 ? 0.22 : clamp(0.03 + Math.pow(rng(), 1.8) * 0.5, 0.03, 0.5);
    const dob = addDays(today, -Math.round(age * 365.25) - Math.floor(20 + rng() * 300));
    return {
      id: 'p' + (i + 1), code: 'PT-' + String(100 + i * 11).padStart(5, '0'), name: name, first: first, age: age, dob: dob,
      sex: /^(Maria|Kristine|Liza|Angela|Carla|Grace|Bea|Joy|Andrea|Patricia|Camille|Hazel|Nina|Sofia|Rhea|Lorna|Trisha)$/.test(first) ? 'F' : 'M',
      phone: '09' + pick(['17', '18', '27', '05', '98', '19']) + ' 555 ' + String(1000 + Math.floor(rng() * 8999)).slice(0, 4),
      email: name.toLowerCase().replace(/\s+/g, '.').replace(/ñ/g, 'n') + '@email.com',
      area: area[0], dist: +(area[1] + (rng() - 0.5)).toFixed(1),
      smsConsent: i === 0 ? true : rng() > 0.15, dpaConsent: true, dpaDate: addDays(today, -Math.floor(200 + rng() * 500)),
      prefChannel: 'SMS', since: addDays(today, -Math.floor(120 + rng() * 900)), prop: prop,
      medical: { conditions: i === 0 ? ['htn'] : [], updated: '' }, guardian: i === MINOR ? { name: 'Rowena Javier', phone: '0918 555 2210', relation: 'Mother' } : null
    };
  });
  patients.forEach((p) => { if (!p.smsConsent) p.prefChannel = 'Email'; });

  const appts = [];
  let seq = 1000;
  const W = { 1: 0.9, 2: 0.55, 3: 0.5, 4: 0.82, 5: 0.6, 6: 0.85 };
  const isHol = (iso) => holidays.some((h) => h.date === iso);
  const quoteOf = (ids) => sum(ids.map((id) => (services.find((s) => s.id === id) || { fee: 0 }).fee));
  for (let k = -63; k <= 24; k++) {
    const day = addDays(today, k);
    const w = dow(day);
    if (w === 0 || isHol(day)) continue;
    dentists.forEach((d) => {
      if (!d.days.includes(w) || d.leave.some((l) => l.date === day)) return;
      const slots = slotTimesFor(d, day);
      let fill = W[w] * (0.78 + rng() * 0.32);
      if (k > 0) fill *= Math.max(0.12, 1 - k / 22);
      const n = Math.min(d.cap, Math.round(slots.length * fill));
      const pool = slots.slice();
      const used = new Set();
      for (let j = 0; j < n && pool.length; j++) {
        const t = pool.splice(Math.floor(rng() * pool.length), 1)[0];
        let p; let guard = 0;
        do { p = patients[1 + Math.floor(rng() * (patients.length - 1))]; guard++; } while ((used.has(p.id) || p.id === 'p' + (MINOR + 1)) && guard < 20);
        used.add(p.id);
        const svc = [pick(MIX[d.id])];
        if (rng() < 0.16 && svc[0] !== 'srv-2') svc.unshift('srv-2');
        const lead = Math.floor(1 + Math.pow(rng(), 1.5) * 28);
        const a = { id: 'APT-' + (seq++), patientId: p.id, dentistId: d.id, date: day, time: t, dur: 30, services: svc, quote: quoteOf(svc), bookedOn: addDays(day, -lead),
          source: rng() < 0.32 ? 'Patient portal' : 'Front desk', status: 'Pending', notes: '', reminder: { state: 'sent', channel: p.prefChannel, at: addDays(day, -1) + ' 09:00' }, history: [] };
        const rw = sum(svc.map((id) => services.find((s) => s.id === id).rw));
        if (k < 0) {
          const pr = clamp(p.prop + (toMin(t) >= 900 ? 0.06 : 0) + (lead > 14 ? 0.05 : 0) + (rw * 0.1), 0.01, 0.9);
          const r = rng();
          a.status = r < pr ? 'No-show' : (r < pr + 0.04 ? 'Cancelled' : 'Completed');
          if (k >= -3 && a.status !== 'Cancelled' && rng() < 0.45) a.status = 'Pending';
        } else if (k === 0) {
          a.status = rng() < 0.55 ? 'Confirmed' : 'Pending';
        } else {
          a.status = rng() < 0.5 ? 'Confirmed' : 'Pending';
          if (rng() < 0.05) a.status = 'Cancelled';
          a.reminder = (k <= 7 && a.status === 'Pending') ? { state: 'pending', channel: p.prefChannel, at: null } : (a.status === 'Confirmed' ? { state: 'sent', channel: p.prefChannel, at: addDays(today, -1) + ' 09:00' } : { state: 'scheduled', channel: p.prefChannel, at: null });
        }
        a.history.push({ at: a.bookedOn + ' 10:00', text: 'Booked via ' + a.source });
        appts.push(a);
      }
    });
  }

  // Demo patient (p1 · Jose Ramirez): curated history so every portal feature has data.
  const jose = patients[0];
  const freeSlot = (dId, fromK, wantPM) => {
    for (let k = fromK; k < fromK + 30; k++) {
      const day = addDays(today, k); const d = dentists.find((x) => x.id === dId);
      if (!d.days.includes(dow(day)) || isHol(day) || d.leave.some((l) => l.date === day)) continue;
      const taken = new Set(appts.filter((a) => a.dentistId === dId && a.date === day && a.status !== 'Cancelled').map((a) => a.time));
      const opts = slotTimesFor(d, day).filter((t) => !taken.has(t) && (wantPM ? toMin(t) >= 780 : toMin(t) < 720));
      if (opts.length) return { date: day, time: opts[0] };
    }
    return null;
  };
  const mk = (dId, slot, svc, status, extra) => {
    const a = Object.assign({ id: 'APT-' + (seq++), patientId: jose.id, dentistId: dId, date: slot.date, time: slot.time, dur: 30, services: svc, quote: quoteOf(svc), bookedOn: addDays(slot.date, -10),
      source: 'Patient portal', status: status, notes: '', reminder: { state: 'sent', channel: 'SMS', at: addDays(slot.date, -1) + ' 09:00' }, history: [{ at: addDays(slot.date, -10) + ' 10:00', text: 'Booked via Patient portal' }] }, extra || {});
    appts.push(a); return a;
  };
  const past1 = freeSlot('d1', -40, false); if (past1) mk('d1', past1, ['srv-1', 'srv-3'], 'Completed');
  const past2 = freeSlot('d1', -21, true); if (past2) mk('d1', past2, ['srv-6'], 'Completed');
  const past3 = freeSlot('d2', -12, false); if (past3) mk('d2', past3, ['srv-1'], 'No-show');
  const past4 = freeSlot('d2', -6, false); if (past4) mk('d2', past4, ['srv-13'], 'Completed');
  const fut1 = freeSlot('d1', 4, true);
  if (fut1) mk('d1', fut1, ['srv-10'], 'Pending', { bookedOn: addDays(today, -2), reminder: { state: 'pending', channel: 'SMS', at: null },
    waiver: { conditions: ['htn'], none: false, consents: ['surgical'], guardian: null, signName: 'Jose Ramirez', signedAt: addDays(today, -2) + ' 19:12' } });

  const waitlist = [];
  const wl = (pid, o) => { const e = Object.assign({ id: 'WL-' + (300 + waitlist.length), patientId: pid, status: 'Waiting', offer: null }, o); waitlist.push(e); return e; };
  wl('p12', { serviceId: 'srv-3', dentistId: 'any', days: [1, 4], tod: 'AM', addedAt: addDays(today, -18) + ' 09:12',
    origin: { channel: 'Front desk', by: 'Ana Cruz', reason: 'Requested an earlier cleaning; no Monday/Thursday morning slots were open.' }, log: [{ at: addDays(today, -18) + ' 09:12', text: 'Added by front desk (Ana Cruz) during a phone call' }] });
  wl('p1', { serviceId: 'srv-9', dentistId: 'd1', days: [2, 5], tod: 'PM', addedAt: addDays(today, -9) + ' 19:40',
    origin: { channel: 'Patient portal', by: 'Jose Ramirez', reason: 'Wanted an earlier Tuesday/Friday afternoon with Dr. Santos; the next open slot was 3+ weeks away.' },
    log: [{ at: addDays(today, -9) + ' 19:40', text: 'You joined the waitlist from the patient portal' }, { at: addDays(today, -8) + ' 10:05', text: 'Front desk reviewed your request and kept it active' }] });
  wl('p17', { serviceId: 'srv-1', dentistId: 'd2', days: [3, 6], tod: 'Any', addedAt: addDays(today, -7) + ' 14:02',
    origin: { channel: 'Auto: no-show follow-up', by: 'DentAttain', reason: 'Missed a consultation; system suggested a rebooking slot from the waitlist.' }, log: [{ at: addDays(today, -7) + ' 14:02', text: 'Created automatically after a missed visit' }] });
  wl('p25', { serviceId: 'srv-16', dentistId: 'd1', days: [6], tod: 'AM', addedAt: addDays(today, -5) + ' 11:30',
    origin: { channel: 'Patient portal', by: 'Hazel Tan', reason: 'Saturday mornings fully booked for 2 weeks.' }, log: [{ at: addDays(today, -5) + ' 11:30', text: 'Joined from the patient portal' }] });
  wl('p9', { serviceId: 'srv-6', dentistId: 'any', days: [1, 2, 4, 5], tod: 'Any', addedAt: addDays(today, -3) + ' 08:45',
    origin: { channel: 'Front desk', by: 'Ana Cruz', reason: 'Walk-in; asked to be called if an earlier slot opens.' }, log: [{ at: addDays(today, -3) + ' 08:45', text: 'Added at the front desk (walk-in)' }] });
  wl('p21', { serviceId: 'srv-13', dentistId: 'd2', days: [1, 4, 6], tod: 'PM', addedAt: addDays(today, -2) + ' 16:20',
    origin: { channel: 'Auto: no-show follow-up', by: 'DentAttain', reason: 'Two missed bracket adjustments; auto-recovery queued an earlier slot.' }, log: [{ at: addDays(today, -2) + ' 16:20', text: 'Created automatically after a missed visit' }] });

  const feedback = [];
  const COMMENTS = [
    [5, 'Very gentle and explained every step. The clinic was spotless.', ['Staff courtesy', 'Cleanliness', 'Explanation of treatment']],
    [5, 'Dr. Santos is the best! Hindi masakit ang extraction.', ['Pain management', 'Staff courtesy']],
    [4, 'Good service. Waited about 20 minutes past my schedule though.', ['Cleanliness']],
    [3, 'Treatment was fine but the reminder SMS came very late.', ['Explanation of treatment']],
    [5, 'Booking online was easy and I got a reminder the day before.', ['Booking experience', 'Staff courtesy']],
    [2, 'Waited almost an hour. Please manage the schedule better.', []],
    [4, 'Friendly receptionist, clear pricing.', ['Staff courtesy', 'Booking experience']],
    [5, 'My braces adjustment was quick. Thank you Doc Paolo!', ['Explanation of treatment']]
  ];
  const done = appts.filter((a) => a.status === 'Completed' && a.patientId !== 'p1').slice(-40);
  COMMENTS.forEach((c, i) => {
    const a = done[i * 4 + 1]; if (!a) return;
    feedback.push({ id: 'FB-' + (500 + i), patientId: a.patientId, apptId: a.id, dentistId: a.dentistId, rating: c[0], liked: c[2], recommend: c[0] >= 4, comment: c[1],
      at: addDays(a.date, 1) + ' 18:2' + i, status: i < 5 ? 'Reviewed' : 'New', reply: i === 2 ? 'Thank you, we have added a second front-desk staff on peak mornings.' : (i === 3 ? 'Sorry about that! We now send reminders 3 days and 1 day before your visit.' : ''), replyAt: i === 2 || i === 3 ? addDays(a.date, 2) + ' 09:00' : '' });
  });

  // Hashed credentials only (data/seed-accounts.js). Trisha Javier (p35) is the demo minor account.
  const users = seedAccounts();

  return { version: VERSION, generatedFor: today, rev: 1, dentists: dentists, services: services, rules: rules, holidays: holidays, users: users, patients: patients,
    appts: appts, waitlist: waitlist, feedback: feedback,
    model: { lastTrained: addDays(today, -14) + ' 02:00', trainedOn: 4812, outcomesSince: 0, algo: 'FastTree' }, audit: [], security: { accountsMac: '' } };
}
