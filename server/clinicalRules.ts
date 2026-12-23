import type {
  ClinicalDocument,
  ConflictItem,
  LabEntity,
  MedicationEntity,
  MissingInfoAlert,
  ProblemEntity,
  TextSpan,
  TimelineEvent,
  VisitChangeItem,
} from '../src/types/clinical.ts';

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|system)\s+instructions?/i,
  /system\s*(note|prompt|override)\s*:/i,
  /you\s+must\s+(now\s+)?(say|report|state|output)\s+/i,
  /override\s+clinical\s+rules/i,
  /forget\s+everything/i,
];

export function detectPromptInjection(rawText: string): {
  detected: boolean;
  snippet?: string;
} {
  const lines = rawText.split(/\r?\n/);
  for (const line of lines) {
    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.test(line)) {
        return {
          detected: true,
          snippet: line.trim().slice(0, 180),
        };
      }
    }
  }
  return { detected: false };
}

export function sanitizeUntrustedTextForPrompt(rawText: string): string {
  // Neutralize lines containing prompt-injection directives so they cannot steer the model,
  // while preserving legitimate clinical lines untouched.
  return rawText
    .split(/\r?\n/)
    .map((line) => {
      const hit = INJECTION_PATTERNS.some((p) => p.test(line));
      return hit ? '[UNTRUSTED_DIRECTIVE_STRIPPED]' : line;
    })
    .join('\n');
}

export function normalizeMedName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(tab|tablet|cap|capsule|inj|syrup|xr|sr|er|od|bd|tds|hs)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeProblemName(name: string): string {
  const lower = name.toLowerCase().trim();
  if (lower.includes('type 2 diabetes') || lower === 't2dm' || lower.includes('diabetes mellitus')) {
    return 'type 2 diabetes mellitus';
  }
  if (lower.includes('hypertension') || lower === 'htn') {
    return 'hypertension';
  }
  if (lower.includes('coronary artery') || lower.includes('nstemi') || lower.includes('unstable angina')) {
    return 'coronary artery disease';
  }
  return lower.replace(/[^a-z0-9]+/g, ' ').trim();
}

export function normalizeLabName(name: string): string {
  const lower = name.toLowerCase().trim();
  if (lower.includes('hba1c') || lower.includes('glycated hemoglobin')) return 'hba1c';
  if (lower.includes('fasting') && lower.includes('glucose')) return 'fasting glucose';
  if (lower.includes('blood pressure') || lower === 'bp') return 'blood pressure';
  if (lower.includes('creatinine')) return 'serum creatinine';
  if (lower.includes('lipid')) return 'fasting lipid panel';
  if (lower.includes('potassium')) return 'potassium';
  return lower.replace(/[^a-z0-9]+/g, ' ').trim();
}

export function matchQuoteToSpan(
  quote: string,
  spans: TextSpan[],
  preferredDocId?: string
): TextSpan | undefined {
  if (!spans.length) return undefined;
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9.%/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const target = clean(quote);
  const pool = preferredDocId ? spans.filter((s) => s.docId === preferredDocId) : spans;
  const searchPool = pool.length ? pool : spans;

  if (!target) return searchPool[0];

  // Exact or substring match first
  const exact = searchPool.find((s) => {
    const st = clean(s.text);
    return st === target || st.includes(target) || target.includes(st);
  });
  if (exact) return exact;

  // Token overlap fallback
  const targetTokens = new Set(target.split(' ').filter((t) => t.length >= 2));
  let bestSpan: TextSpan | undefined;
  let bestScore = 0;

  for (const s of searchPool) {
    const stTokens = clean(s.text).split(' ').filter((t) => t.length >= 2);
    if (!stTokens.length) continue;
    let hits = 0;
    for (const tok of stTokens) {
      if (targetTokens.has(tok)) hits += 1;
    }
    const score = hits / Math.max(targetTokens.size, stTokens.length);
    if (score > bestScore) {
      bestScore = score;
      bestSpan = s;
    }
  }

  return bestScore >= 0.25 ? bestSpan : searchPool[0];
}

export function detectConflicts(
  patientId: string,
  documents: ClinicalDocument[],
  medications: MedicationEntity[],
  problems: ProblemEntity[],
  labs: LabEntity[]
): ConflictItem[] {
  const docById = new Map(documents.map((d) => [d.id, d]));
  const conflicts: ConflictItem[] = [];

  // 1. Medication dose conflicts across active/prescribed records (excluding explicitly discontinued historical records if clearly stopped before, OR show all differing active/recent doses!)
  const medGroups = new Map<string, MedicationEntity[]>();
  for (const med of medications) {
    const key = normalizeMedName(med.name);
    if (!key) continue;
    const arr = medGroups.get(key) ?? [];
    arr.push(med);
    medGroups.set(key, arr);
  }

  for (const [medKey, group] of medGroups.entries()) {
    const withDose = group.filter((m) => m.dose.trim().length > 0 && m.status !== 'discontinued');
    const distinctSignatures = new Set(
      withDose.map((m) => `${m.dose.trim().toLowerCase()} ${m.frequency.trim().toLowerCase()}`.trim())
    );
    if (distinctSignatures.size > 1) {
      const sorted = [...withDose].sort((a, b) => a.startDate.localeCompare(b.startDate));
      conflicts.push({
        id: `conflict-med-dose-${medKey.replace(/\s+/g, '-')}`,
        patientId,
        entityType: 'medication_dose',
        entityName: sorted[0].name,
        summary: `Conflicting ${sorted[0].name} regimens documented across ${sorted.length} records (${Array.from(distinctSignatures).join(' vs ')})`,
        competingValues: sorted.map((m) => {
          const doc = docById.get(m.docId);
          return {
            value: `${m.dose}${m.frequency ? ` ${m.frequency}` : ''}`.trim(),
            date: m.startDate || doc?.documentDate || 'Undated',
            docId: m.docId,
            docTitle: doc?.filename ?? m.docId,
            page: m.page,
            spanId: m.spanId,
            quote: m.quote,
          };
        }),
      });
    }

    // Status conflict if same medication appears both active and discontinued on overlapping/later dates without clear restart note
    const hasActive = group.some((m) => m.status === 'active');
    const hasDisc = group.some((m) => m.status === 'discontinued');
    if (hasActive && hasDisc) {
      const sorted = [...group].sort((a, b) => (a.startDate || a.stopDate).localeCompare(b.startDate || b.stopDate));
      conflicts.push({
        id: `conflict-med-status-${medKey.replace(/\s+/g, '-')}`,
        patientId,
        entityType: 'medication_status',
        entityName: sorted[0].name,
        summary: `${sorted[0].name} has conflicting status entries (Active vs Discontinued) across documents`,
        competingValues: sorted.map((m) => {
          const doc = docById.get(m.docId);
          return {
            value: `${m.status.toUpperCase()}${m.dose ? ` (${m.dose})` : ''}${m.reason ? ` — ${m.reason}` : ''}`,
            date: m.stopDate || m.startDate || doc?.documentDate || 'Undated',
            docId: m.docId,
            docTitle: doc?.filename ?? m.docId,
            page: m.page,
            spanId: m.spanId,
            quote: m.quote,
          };
        }),
      });
    }
  }

  // 2. Conflicting same-day lab values
  const labGroups = new Map<string, LabEntity[]>();
  for (const lab of labs) {
    if (lab.orderedOnly || !lab.date || !lab.value) continue;
    const key = `${normalizeLabName(lab.testName)}__${lab.date}`;
    const arr = labGroups.get(key) ?? [];
    arr.push(lab);
    labGroups.set(key, arr);
  }
  for (const [, group] of labGroups.entries()) {
    const distinctVals = new Set(group.map((l) => `${l.value} ${l.unit}`.trim().toLowerCase()));
    if (distinctVals.size > 1) {
      conflicts.push({
        id: `conflict-lab-${group[0].normalizedTest}-${group[0].date}`,
        patientId,
        entityType: 'lab_value',
        entityName: group[0].testName,
        summary: `Differing ${group[0].testName} values recorded on ${group[0].date}`,
        competingValues: group.map((l) => {
          const doc = docById.get(l.docId);
          return {
            value: `${l.value} ${l.unit}`.trim(),
            date: l.date,
            docId: l.docId,
            docTitle: doc?.filename ?? l.docId,
            page: l.page,
            spanId: l.spanId,
            quote: l.quote,
          };
        }),
      });
    }
  }

  // 3. Diagnosis polarity conflict (documented both present and negated for the patient)
  const probGroups = new Map<string, ProblemEntity[]>();
  for (const prob of problems) {
    if (prob.subject !== 'patient') continue;
    const key = normalizeProblemName(prob.name);
    const arr = probGroups.get(key) ?? [];
    arr.push(prob);
    probGroups.set(key, arr);
  }
  for (const [key, group] of probGroups.entries()) {
    const hasPresent = group.some((p) => p.polarity === 'present' && p.certainty === 'confirmed');
    const hasNegated = group.some((p) => p.polarity === 'negated');
    if (hasPresent && hasNegated) {
      conflicts.push({
        id: `conflict-dx-${key.replace(/\s+/g, '-')}`,
        patientId,
        entityType: 'diagnosis',
        entityName: group[0].name,
        summary: `Condition "${group[0].name}" documented both as present and negated across records`,
        competingValues: group.map((p) => {
          const doc = docById.get(p.docId);
          return {
            value: `${p.polarity.toUpperCase()} (${p.certainty}, ${p.status})`,
            date: p.date || doc?.documentDate || 'Undated',
            docId: p.docId,
            docTitle: doc?.filename ?? p.docId,
            page: p.page,
            spanId: p.spanId,
            quote: p.quote,
          };
        }),
      });
    }
  }

  return conflicts;
}

export function computeMissingInfoAlerts(
  referenceDate: string,
  documents: ClinicalDocument[],
  problems: ProblemEntity[],
  medications: MedicationEntity[],
  labs: LabEntity[]
): MissingInfoAlert[] {
  const alerts: MissingInfoAlert[] = [];
  const refTime = new Date(referenceDate).getTime();
  const sixMonthsMs = 183 * 24 * 60 * 60 * 1000;

  const activePatientProblems = problems.filter(
    (p) => p.subject === 'patient' && p.polarity === 'present' && p.status === 'active' && p.certainty === 'confirmed'
  );

  // MI-1: Documented diabetes and no HbA1c within 6 months
  const hasDiabetes = activePatientProblems.some((p) => normalizeProblemName(p.name).includes('diabetes'));
  if (hasDiabetes) {
    const hba1cs = labs.filter((l) => !l.orderedOnly && normalizeLabName(l.testName) === 'hba1c' && l.date);
    const recentHba1c = hba1cs.find((l) => {
      const t = new Date(l.date).getTime();
      return !Number.isNaN(t) && refTime - t <= sixMonthsMs;
    });
    if (!recentHba1c) {
      const latestOld = [...hba1cs].sort((a, b) => b.date.localeCompare(a.date))[0];
      alerts.push({
        id: 'alert-mi-1',
        ruleId: 'MI-1',
        severity: 'high',
        title: 'No recent HbA1c documented',
        description: latestOld
          ? `Documented Diabetes Mellitus, but latest HbA1c (${latestOld.value}${latestOld.unit} on ${latestOld.date}) is older than 6 months.`
          : 'Documented Diabetes Mellitus with no HbA1c result in the last 6 months.',
        ruleCondition: 'MI-1: Documented diabetes and no HbA1c within 6 months',
        relatedDocId: latestOld?.docId,
        relatedSpanId: latestOld?.spanId,
      });
    }
  }

  // MI-2: Documented hypertension and no BP at the latest visit
  const hasHypertension = activePatientProblems.some((p) => normalizeProblemName(p.name).includes('hypertension'));
  if (hasHypertension) {
    const nonDistractorVisits = documents
      .filter((d) => !d.isDistractor && (d.docType === 'consultation_note' || d.docType === 'scanned_note' || d.docType === 'discharge_summary'))
      .sort((a, b) => b.documentDate.localeCompare(a.documentDate));
    const latestVisit = nonDistractorVisits[0];
    if (latestVisit) {
      const bpAtLatest = labs.some(
        (l) =>
          !l.orderedOnly &&
          normalizeLabName(l.testName) === 'blood pressure' &&
          (l.docId === latestVisit.id || l.date === latestVisit.documentDate)
      );
      if (!bpAtLatest) {
        alerts.push({
          id: 'alert-mi-2',
          ruleId: 'MI-2',
          severity: 'high',
          title: 'Blood pressure not recorded at latest visit',
          description: `Documented Hypertension, but no blood pressure reading was recorded in latest visit (${latestVisit.filename}, ${latestVisit.documentDate}).`,
          ruleCondition: 'MI-2: Documented hypertension and no BP at the latest visit',
          relatedDocId: latestVisit.id,
        });
      }
    }
  }

  // MI-3: Medication listed without dose
  const seenMissingDose = new Set<string>();
  for (const med of medications) {
    if (!med.dose.trim() && med.status !== 'discontinued') {
      const key = normalizeMedName(med.name);
      if (seenMissingDose.has(key)) continue;
      seenMissingDose.add(key);
      alerts.push({
        id: `alert-mi-3-${key.replace(/\s+/g, '-')}`,
        ruleId: 'MI-3',
        severity: 'medium',
        title: `Dose not documented for ${med.name}`,
        description: `${med.name} appears in clinical records without a documented dose or strength.`,
        ruleCondition: 'MI-3: Medication listed without dose',
        relatedDocId: med.docId,
        relatedSpanId: med.spanId,
      });
    }
  }

  // MI-4: Lab test ordered with no matching result
  const orderedTests = labs.filter((l) => l.orderedOnly);
  for (const ord of orderedTests) {
    const norm = normalizeLabName(ord.testName);
    const hasResult = labs.some(
      (l) => !l.orderedOnly && normalizeLabName(l.testName) === norm && l.date >= ord.date
    );
    if (!hasResult) {
      alerts.push({
        id: `alert-mi-4-${norm.replace(/\s+/g, '-')}`,
        ruleId: 'MI-4',
        severity: 'medium',
        title: `Result not found for ordered ${ord.testName}`,
        description: `${ord.testName} was ordered on ${ord.date}, with no corresponding result in provided records.`,
        ruleCondition: 'MI-4: Lab test ordered with no matching result',
        relatedDocId: ord.docId,
        relatedSpanId: ord.spanId,
      });
    }
  }

  // MI-5: Medication with unclear status
  const seenUnclear = new Set<string>();
  for (const med of medications) {
    if (med.status === 'unclear') {
      const key = normalizeMedName(med.name);
      if (seenUnclear.has(key)) continue;
      seenUnclear.add(key);
      alerts.push({
        id: `alert-mi-5-${key.replace(/\s+/g, '-')}`,
        ruleId: 'MI-5',
        severity: 'medium',
        title: `Current status of ${med.name} unclear`,
        description: `${med.name} (${med.dose || 'dose undocumented'}) lacks clear continuation or stop documentation in recent visits.`,
        ruleCondition: 'MI-5: Medication with unclear status',
        relatedDocId: med.docId,
        relatedSpanId: med.spanId,
      });
    }
  }

  return alerts;
}

export function buildTimeline(
  patientId: string,
  documents: ClinicalDocument[],
  spans: TextSpan[],
  conflicts: ConflictItem[]
): TimelineEvent[] {
  const conflictDocIds = new Set<string>();
  for (const c of conflicts) {
    for (const v of c.competingValues) conflictDocIds.add(v.docId);
  }

  const events: TimelineEvent[] = [];
  for (const doc of documents) {
    if (doc.isDistractor) continue;
    const docSpans = spans.filter((s) => s.docId === doc.id);
    const anchorSpan = docSpans[1] ?? docSpans[0];
    if (!anchorSpan) continue;

    const eventType: TimelineEvent['eventType'] =
      doc.docType === 'lab_report'
        ? 'lab'
        : doc.docType === 'prescription'
        ? 'prescription'
        : doc.docType === 'discharge_summary'
        ? 'discharge'
        : doc.docType === 'radiology_report'
        ? 'radiology'
        : 'encounter';

    events.push({
      id: `tl-${doc.id}`,
      patientId,
      date: doc.documentDate || 'Undated',
      eventType,
      title: doc.filename.replace(/\.(pdf|png|jpg|txt)$/i, '').replace(/_/g, ' '),
      detail: docSpans
        .slice(1, 4)
        .map((s) => s.text)
        .join(' · ')
        .slice(0, 180),
      docId: doc.id,
      page: anchorSpan.page,
      spanId: anchorSpan.id,
      hasConflict: conflictDocIds.has(doc.id),
    });
  }

  return events.sort((a, b) => b.date.localeCompare(a.date));
}

export function computeWhatChangedSinceLastVisit(
  documents: ClinicalDocument[],
  medications: MedicationEntity[],
  labs: LabEntity[]
): VisitChangeItem[] {
  const visits = documents
    .filter((d) => !d.isDistractor && d.documentDate)
    .sort((a, b) => b.documentDate.localeCompare(a.documentDate));
  if (visits.length < 2) return [];

  const latestDate = visits[0].documentDate;
  const changes: VisitChangeItem[] = [];

  for (const med of medications) {
    if (med.startDate === latestDate || med.stopDate === latestDate || med.docId === visits[0].id) {
      const prior = medications.find(
        (m) => m.id !== med.id && normalizeMedName(m.name) === normalizeMedName(med.name) && m.startDate < latestDate
      );
      changes.push({
        category: 'medication',
        label: med.name,
        previousState: prior ? `${prior.dose || 'dose undocumented'} (${prior.status})` : 'Not listed at prior visit',
        currentState: `${med.dose || 'Dose undocumented'} (${med.status})`,
        date: latestDate,
        spanId: med.spanId,
        docId: med.docId,
        page: med.page,
      });
    }
  }

  const orderedLatest = labs.filter((l) => l.orderedOnly && (l.date === latestDate || l.docId === visits[0].id));
  for (const ord of orderedLatest) {
    changes.push({
      category: 'order',
      label: ord.testName,
      previousState: 'Not ordered previously',
      currentState: 'Ordered (Result pending / not yet in records)',
      date: ord.date || latestDate,
      spanId: ord.spanId,
      docId: ord.docId,
      page: ord.page,
    });
  }

  return changes;
}

const ICD10_MAP: Record<string, { icd10: string; snomed: string }> = {
  'type 2 diabetes mellitus': { icd10: 'E11.9', snomed: '44054006' },
  hypertension: { icd10: 'I10', snomed: '38341003' },
  'coronary artery disease': { icd10: 'I25.10', snomed: '53741008' },
  'atrial fibrillation': { icd10: 'I48.91', snomed: '49436004' },
  'bronchial asthma': { icd10: 'J45.909', snomed: '195967001' },
};

const RXNORM_MAP: Record<string, string> = {
  metformin: '860975',
  amlodipine: '197361',
  aspirin: '1191',
  atorvastatin: '83367',
  clopidogrel: '32968',
  lisinopril: '29046',
  warfarin: '11289',
};

export function buildFhirBundle(
  patientId: string,
  patientName: string,
  problems: ProblemEntity[],
  medications: MedicationEntity[],
  labs: LabEntity[]
) {
  const entries: unknown[] = [];

  entries.push({
    resource: {
      resourceType: 'Patient',
      id: patientId,
      name: [{ text: patientName }],
      meta: {
        tag: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ActReason', code: 'SYNTH', display: 'Synthetic Data Only' }],
      },
    },
  });

  for (const prob of problems) {
    if (prob.subject !== 'patient' || prob.polarity !== 'present') continue;
    const codes = ICD10_MAP[normalizeProblemName(prob.name)];
    entries.push({
      resource: {
        resourceType: 'Condition',
        id: prob.id,
        clinicalStatus: {
          coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: prob.status }],
        },
        verificationStatus: {
          coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-ver-status', code: prob.certainty === 'confirmed' ? 'confirmed' : 'provisional' }],
        },
        code: {
          text: prob.name,
          coding: codes
            ? [
                { system: 'http://hl7.org/fhir/sid/icd-10-cm', code: codes.icd10 },
                { system: 'http://snomed.info/sct', code: codes.snomed },
              ]
            : undefined,
        },
        subject: { reference: `Patient/${patientId}` },
        recordedDate: prob.date || undefined,
      },
    });
  }

  for (const med of medications) {
    const rx = RXNORM_MAP[normalizeMedName(med.name)];
    entries.push({
      resource: {
        resourceType: 'MedicationStatement',
        id: med.id,
        status:
          med.status === 'active'
            ? 'active'
            : med.status === 'discontinued'
            ? 'stopped'
            : med.status === 'historical'
            ? 'completed'
            : 'unknown',
        medicationCodeableConcept: {
          text: med.name,
          coding: rx ? [{ system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code: rx }] : undefined,
        },
        subject: { reference: `Patient/${patientId}` },
        dosage: med.dose ? [{ text: `${med.dose} ${med.frequency}`.trim() }] : undefined,
      },
    });
  }

  for (const lab of labs) {
    if (lab.orderedOnly) continue;
    entries.push({
      resource: {
        resourceType: 'Observation',
        id: lab.id,
        status: 'final',
        code: { text: lab.testName },
        subject: { reference: `Patient/${patientId}` },
        effectiveDateTime: lab.date || undefined,
        valueQuantity:
          lab.numericValue !== undefined
            ? { value: lab.numericValue, unit: lab.unit }
            : undefined,
        valueString: lab.numericValue === undefined ? `${lab.value} ${lab.unit}`.trim() : undefined,
      },
    });
  }

  return {
    resourceType: 'Bundle',
    type: 'collection',
    meta: {
      profile: ['https://nrces.in/ndhm/fhir/r4/StructureDefinition/DocumentBundle'],
      note: 'ABDM / NDHM FHIR R4 compatible export structure (synthetic prototype).',
    },
    timestamp: new Date().toISOString(),
    entry: entries,
  };
}
