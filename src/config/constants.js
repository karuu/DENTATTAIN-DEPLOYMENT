/**
 * Clinic reference data and static configuration (catalogue seed, consents, conditions, risk plan, model features).
 */
export const CLINIC = {
  name: 'Ngiti Dental Clinic',
  tagline: 'Family & cosmetic dentistry',
  addr1: '2F Molino Commercial Center, Molino Blvd.',
  addr2: 'Molino III, Bacoor City, Cavite 4102',
  landline: '(046) 123 4567',
  mobile: '0917 123 4567',
  email: 'hello@ngitidental.ph',
  dpo: 'dpo@ngitidental.ph',
  hours: [['Mon – Fri', '8:00 AM – 5:00 PM'], ['Saturday', '8:00 AM – 12:00 NN'], ['Sun & holidays', 'Closed']]
};

export const SERVICE_CATS = ['Diagnostic & Preventive', 'Restorative', 'Endodontics & Surgery', 'Orthodontics & Periodontics', 'Cosmetic & Prosthodontics'];

export const CAT_SHORT = { 'Diagnostic & Preventive': 'Preventive', 'Restorative': 'Restorative', 'Endodontics & Surgery': 'Endo/Surgery', 'Orthodontics & Periodontics': 'Ortho/Perio', 'Cosmetic & Prosthodontics': 'Cosmetic/Prostho' };

export const CAT_COLORS = { 'Diagnostic & Preventive': 'var(--chart-blue)', 'Restorative': 'var(--chart-indigo)', 'Endodontics & Surgery': 'var(--chart-red)', 'Orthodontics & Periodontics': 'var(--chart-green)', 'Cosmetic & Prosthodontics': 'var(--chart-champagne)' };

/** Admin-editable catalogue seed. `consent` drives the procedure-specific waiver shown at booking. */
export const SEED_SERVICES = [
  { id: 'srv-1', name: 'Consultation & Oral Exam', category: 'Diagnostic & Preventive', fee: 500, duration: 30, rw: 0.2, active: true, consent: '', description: 'Comprehensive oral examination and charting' },
  { id: 'srv-2', name: 'Digital X-Ray & Treatment Planning', category: 'Diagnostic & Preventive', fee: 900, duration: 30, rw: 0.1, active: true, consent: '', description: 'Periapical / panoramic imaging with a written plan' },
  { id: 'srv-3', name: 'Oral Prophylaxis (Deep Cleaning)', category: 'Diagnostic & Preventive', fee: 1500, duration: 45, rw: 0.0, active: true, consent: '', description: 'Ultrasonic scaling and polish' },
  { id: 'srv-4', name: 'Fluoride Treatment', category: 'Diagnostic & Preventive', fee: 800, duration: 15, rw: -0.05, active: true, consent: '', description: 'Topical fluoride varnish for caries prevention' },
  { id: 'srv-5', name: 'Pit & Fissure Sealant', category: 'Diagnostic & Preventive', fee: 1000, duration: 30, rw: 0.05, active: true, consent: '', description: 'Resin sealant on molar grooves, per tooth' },
  { id: 'srv-6', name: 'Composite Light-Cure Filling (per tooth)', category: 'Restorative', fee: 1500, duration: 45, rw: 0.1, active: true, consent: '', description: 'Tooth-coloured resin restoration' },
  { id: 'srv-7', name: 'Inlay / Onlay Restoration', category: 'Restorative', fee: 9000, duration: 60, rw: 0.15, active: true, consent: '', description: 'Indirect ceramic or composite restoration' },
  { id: 'srv-8', name: 'Temporary Filling', category: 'Restorative', fee: 700, duration: 20, rw: 0.1, active: true, consent: '', description: 'Interim sedative restoration' },
  { id: 'srv-9', name: 'Root Canal Treatment', category: 'Endodontics & Surgery', fee: 7000, duration: 90, rw: 0.3, active: true, consent: 'surgical', description: 'Pulp removal, cleaning and obturation, per canal' },
  { id: 'srv-10', name: 'Simple Tooth Extraction', category: 'Endodontics & Surgery', fee: 1800, duration: 30, rw: 0.4, active: true, consent: 'surgical', description: 'Non-surgical removal under local anesthesia' },
  { id: 'srv-11', name: 'Surgical Impacted Molar Removal (Wisdom Tooth)', category: 'Endodontics & Surgery', fee: 12000, duration: 90, rw: 0.45, active: true, consent: 'surgical', description: 'Flap surgery and sectioning of impacted third molar' },
  { id: 'srv-12', name: 'Periapical Surgery', category: 'Endodontics & Surgery', fee: 15000, duration: 90, rw: 0.35, active: true, consent: 'surgical', description: 'Apicoectomy and retrograde filling' },
  { id: 'srv-13', name: 'Orthodontic Bracket Adjustment', category: 'Orthodontics & Periodontics', fee: 1500, duration: 30, rw: 0.15, active: true, consent: '', description: 'Wire change and bracket tightening' },
  { id: 'srv-14', name: 'Retainer Installation', category: 'Orthodontics & Periodontics', fee: 6000, duration: 45, rw: 0.1, active: true, consent: '', description: 'Fixed or removable retainer fitting' },
  { id: 'srv-15', name: 'Deep Periodontal Scaling & Root Planing', category: 'Orthodontics & Periodontics', fee: 4500, duration: 60, rw: 0.15, active: true, consent: '', description: 'Subgingival debridement, per quadrant' },
  { id: 'srv-16', name: 'Laser Teeth Whitening', category: 'Cosmetic & Prosthodontics', fee: 12000, duration: 60, rw: -0.2, active: true, consent: 'whitening', description: 'In-office laser-activated whitening' },
  { id: 'srv-17', name: 'Porcelain Veneers', category: 'Cosmetic & Prosthodontics', fee: 15000, duration: 90, rw: -0.1, active: true, consent: '', description: 'Per veneer, includes preparation and bonding' },
  { id: 'srv-18', name: 'Removable Partial / Full Denture Fitting', category: 'Cosmetic & Prosthodontics', fee: 8000, duration: 60, rw: 0.3, active: true, consent: '', description: 'Impressions, try-in and final fitting' },
  { id: 'srv-19', name: 'Crown & Bridge Cementation', category: 'Cosmetic & Prosthodontics', fee: 10000, duration: 60, rw: 0.1, active: true, consent: '', description: 'Final cementation of crown or bridge unit' }
];

export const LEGACY_PROC = { 'Consultation': 'srv-1', 'Oral prophylaxis': 'srv-3', 'Filling': 'srv-6', 'Tooth extraction': 'srv-10', 'Root canal': 'srv-9', 'Orthodontic adjustment': 'srv-13', 'Denture fitting': 'srv-18', 'Teeth whitening': 'srv-16' };

export const DENT_CATS = {
  d1: ['Diagnostic & Preventive', 'Restorative', 'Endodontics & Surgery', 'Cosmetic & Prosthodontics'],
  d2: ['Diagnostic & Preventive', 'Endodontics & Surgery', 'Orthodontics & Periodontics', 'Cosmetic & Prosthodontics']
};

export const CONSENTS = {
  surgical: { title: 'Surgical & Anesthesia Informed Consent', tone: 'hi',
    body: 'I understand that the selected procedure(s) involve surgical manipulation and the administration of local anesthesia. Possible risks include post-operative pain, swelling, bleeding, bruising, infection, dry socket, temporary or (rarely) permanent numbness of the lip, tongue or chin due to nerve proximity, sinus involvement for upper teeth, jaw stiffness, and allergic reaction to anesthetic agents. Root canal treatment may fail and require retreatment, surgery or extraction. I agree to follow post-operative instructions, disclose all medications, and arrange transportation if sedation is required. Alternatives, including no treatment, have been explained to me.' },
  whitening: { title: 'Tooth Sensitivity & Enamel Hydration Waiver', tone: 'md',
    body: 'I understand that laser-activated whitening may cause temporary tooth sensitivity, gum irritation and transient enamel dehydration that can make teeth appear chalky for 24–48 hours. Results vary and are not guaranteed; existing crowns, veneers and fillings will not change colour. I agree to avoid staining food and drink for 48 hours, use the recommended desensitising toothpaste, and report prolonged sensitivity to the clinic.' }
};

export const CONDITIONS = [
  { k: 'htn', label: 'Hypertension' }, { k: 'dm', label: 'Diabetes' }, { k: 'bleed', label: 'Bleeding disorder / anticoagulant use' }, { k: 'preg', label: 'Pregnancy' },
  { k: 'alAnes', label: 'Allergy: local anesthetics' }, { k: 'alLatex', label: 'Allergy: latex' }, { k: 'alPen', label: 'Allergy: penicillin' }
];

export const condLabel = (k) => (CONDITIONS.find((c) => c.k === k) || { label: k }).label;

export const STATUSES = ['Pending', 'Confirmed', 'Completed', 'No-show', 'Cancelled'];

export const RISK_PLAN = {
  High: ['SMS 3 days before', 'SMS 1 day before', 'Front-desk phone call 1 day before'],
  Medium: ['SMS 1 day before'],
  Low: ['Email 1 day before']
};

/** Persisted schema version (see data/models.js). Storage keys live in data/store.js and security/auth.js. */
export const VERSION = 5;

export const MODEL_N = 962;

export const FEATURES = [
  ['Prior no-shows', 0.31, 'Smoothed share of the patient’s past visits that were missed. Strongest single signal; a patient with 2 of 4 visits missed starts well above the clinic baseline.'],
  ['Lead time', 0.18, 'Days between booking and visit. Bookings made 3+ weeks ahead are forgotten more often; same-week bookings are rarely missed.'],
  ['Confirmation status', 0.15, 'Patients who reply “I’ll be there” or confirm by phone cut their risk sharply. This is why the reminder queue asks for confirmation.'],
  ['Distance', 0.11, 'Kilometres from the clinic. Patients from Dasmariñas and Las Piñas (12+ km) face longer, less predictable commutes.'],
  ['Time slot', 0.08, 'Late-afternoon slots after 3 PM carry more risk; first-hour morning slots carry less.'],
  ['Procedure risk', 0.07, 'Aggregate risk weight (RW) of the services booked, set by the admin in Services & Fee Management. Extractions and dentures run higher; whitening runs lower.'],
  ['Age', 0.05, 'Patients under 25 miss more visits; older adults slightly more than middle-aged adults.'],
  ['First visit', 0.03, 'New patients without history get a small uplift until outcomes are recorded.'],
  ['Day of week', 0.02, 'Mondays are slightly riskier; Saturdays slightly safer.']
];

export const TOD = { AM: 'Mornings', PM: 'Afternoons', Any: 'Any time' };

export const ORIGIN = { 'Patient portal': ['Portal', 'info'], 'Front desk': ['Phone Walk-in', 'violet'], 'Auto: no-show follow-up': ['Auto-Recovery', 'Medium'] };
