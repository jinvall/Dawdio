import { PROJECT_FORMAT, PROJECT_SCHEMA_VERSION, UniversalProject, clamp } from './types';

const ACTIVE_KEY = 'cadence_active_project_v1';
const BACKUP_KEY = 'cadence_backup_prev_v1';
const SNAPSHOTS_KEY = 'cadence_snapshots_v1';

export interface ProjectSnapshot {
  id: string;
  title: string;
  savedAt: string;
  bpm: number;
  projectJson: string;
}

export interface ValidationResult {
  valid: boolean;
  warnings: string[];
  errors: string[];
}

export function validateProject(raw: unknown): ValidationResult {
  const warnings: string[] = [];
  const errors: string[] = [];

  if (!raw || typeof raw !== 'object') {
    return { valid: false, warnings, errors: ['Project payload is not a JSON object.'] };
  }

  const obj = raw as Partial<UniversalProject>;
  const rawFormat = (raw as { format?: string }).format;
  if (rawFormat !== PROJECT_FORMAT && rawFormat !== 'cadence-project') {
    errors.push(`Invalid format identifier (expected "${PROJECT_FORMAT}").`);
  }
  if (!obj.schemaVersion) {
    warnings.push('Missing schemaVersion; assuming 1.0.0 compatibility.');
  }
  if (!obj.metadata || typeof obj.metadata.bpm !== 'number') {
    errors.push('Missing project metadata or BPM.');
  } else if (obj.metadata.bpm < 30 || obj.metadata.bpm > 300) {
    warnings.push(`BPM ${obj.metadata.bpm} is outside recommended 30–300 range and will be clamped.`);
  }
  if (!Array.isArray(obj.channels) || !Array.isArray(obj.patterns)) {
    errors.push('Missing channels or patterns arrays.');
  }
  if (!obj.mixer || !Array.isArray(obj.mixer.channels) || !obj.mixer.master) {
    errors.push('Missing mixer configuration.');
  }

  return {
    valid: errors.length === 0,
    warnings,
    errors,
  };
}

export function migrateProject(raw: UniversalProject): UniversalProject {
  const cloned: UniversalProject = JSON.parse(JSON.stringify(raw));
  cloned.format = PROJECT_FORMAT;
  cloned.schemaVersion = PROJECT_SCHEMA_VERSION;
  cloned.metadata.bpm = clamp(cloned.metadata.bpm || 120, 30, 300);
  cloned.metadata.swing = clamp(cloned.metadata.swing ?? 0, 0, 75);
  cloned.automationLanes = Array.isArray(cloned.automationLanes) ? cloned.automationLanes : [];
  cloned.markers = Array.isArray(cloned.markers) ? cloned.markers : [];
  cloned.assets = Array.isArray(cloned.assets) ? cloned.assets : [];
  cloned.externalPlugins = Array.isArray(cloned.externalPlugins) ? cloned.externalPlugins : [];
  cloned.tracks = Array.isArray(cloned.tracks) ? cloned.tracks : [];
  cloned.clips = Array.isArray(cloned.clips) ? cloned.clips : [];

  if (!cloned.activePatternId && cloned.patterns.length > 0) {
    cloned.activePatternId = cloned.patterns[0].id;
  }
  return cloned;
}

export function atomicSaveProject(project: UniversalProject): { ok: boolean; error?: string } {
  try {
    const stamped: UniversalProject = {
      ...project,
      metadata: {
        ...project.metadata,
        updatedAt: new Date().toISOString(),
      },
    };
    const serialized = JSON.stringify(stamped);
    const check = validateProject(stamped);
    if (!check.valid) {
      return { ok: false, error: check.errors.join(' ') };
    }

    const previous = localStorage.getItem(ACTIVE_KEY);
    if (previous) {
      localStorage.setItem(BACKUP_KEY, previous);
    }
    localStorage.setItem(ACTIVE_KEY, serialized);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Storage write failed.' };
  }
}

export function loadSavedProject(): {
  project: UniversalProject | null;
  recoveredFromBackup: boolean;
  message?: string;
} {
  const tryParse = (raw: string | null): UniversalProject | null => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      const check = validateProject(parsed);
      if (!check.valid) return null;
      return migrateProject(parsed as UniversalProject);
    } catch {
      return null;
    }
  };

  const active = tryParse(localStorage.getItem(ACTIVE_KEY));
  if (active) return { project: active, recoveredFromBackup: false };

  const backup = tryParse(localStorage.getItem(BACKUP_KEY));
  if (backup) {
    return {
      project: backup,
      recoveredFromBackup: true,
      message: 'Recovered session from previous valid backup snapshot.',
    };
  }
  return { project: null, recoveredFromBackup: false };
}

export function saveSnapshot(project: UniversalProject, label?: string): ProjectSnapshot[] {
  const existing = listSnapshots();
  const snap: ProjectSnapshot = {
    id: `snap_${Date.now()}`,
    title: label?.trim() || project.metadata.title || 'Untitled Session',
    savedAt: new Date().toISOString(),
    bpm: project.metadata.bpm,
    projectJson: JSON.stringify(project),
  };
  const next = [snap, ...existing].slice(0, 10);
  try {
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(next));
  } catch {
    // If quota exceeded, keep trimmed list
    const trimmed = next.slice(0, 3);
    try {
      localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(trimmed));
      return trimmed;
    } catch {
      return existing;
    }
  }
  return next;
}

export function listSnapshots(): ProjectSnapshot[] {
  try {
    const raw = localStorage.getItem(SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function deleteSnapshot(snapshotId: string): ProjectSnapshot[] {
  const next = listSnapshots().filter((s) => s.id !== snapshotId);
  try {
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function exportProjectJson(project: UniversalProject): string {
  return JSON.stringify(project, null, 2);
}

export function parseImportedProject(jsonText: string): {
  project?: UniversalProject;
  validation: ValidationResult;
} {
  try {
    const raw = JSON.parse(jsonText);
    const validation = validateProject(raw);
    if (!validation.valid) return { validation };
    return { project: migrateProject(raw as UniversalProject), validation };
  } catch (err) {
    return {
      validation: {
        valid: false,
        warnings: [],
        errors: [err instanceof Error ? err.message : 'Invalid JSON syntax.'],
      },
    };
  }
}
