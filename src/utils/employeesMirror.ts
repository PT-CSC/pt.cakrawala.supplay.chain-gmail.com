import { Employee } from '../types';

const DURABLE_EMPLOYEES_KEY = 'csc_employees_durable_v1';

export interface DurableEmployeesMirror {
  employees: Employee[];
  deletedEmployeeIds: string[];
  updatedAt: number;
}

function normalizeIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const id = String(item || '').trim();
    if (!id || id.length > 128 || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out.slice(-500);
}

function sanitizeEmployees(raw: unknown): Employee[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is Employee => Boolean(e && typeof e === 'object' && typeof (e as Employee).id === 'string'))
    .map((e) => ({
      id: String(e.id).trim(),
      name: String(e.name || '').trim(),
      email: String(e.email || '').trim().toLowerCase(),
      role: e.role,
      position: String(e.position || '').trim(),
      department: String(e.department || 'Operasional').trim(),
      parentId: String(e.parentId || '').trim(),
      isServerAccount: Boolean(e.isServerAccount || e.role === 'Akun Server'),
      phone: String(e.phone || '-').trim(),
      status: e.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
      hasPassword: Boolean(e.hasPassword),
    }));
}

export function loadEmployeesDurableMirror(): DurableEmployeesMirror | null {
  try {
    const raw = window.localStorage.getItem(DURABLE_EMPLOYEES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DurableEmployeesMirror>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.employees)) {
      return null;
    }
    const employees = sanitizeEmployees(parsed.employees);
    if (employees.length === 0) return null;
    return {
      employees,
      deletedEmployeeIds: normalizeIds(parsed.deletedEmployeeIds),
      updatedAt: typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

export function saveEmployeesDurableMirror(
  employees: Employee[],
  deletedEmployeeIds: string[] = [],
  updatedAt = 0
): DurableEmployeesMirror {
  const clean: DurableEmployeesMirror = {
    employees: sanitizeEmployees(employees),
    deletedEmployeeIds: normalizeIds(deletedEmployeeIds),
    updatedAt: Math.max(0, Math.round(updatedAt)),
  };
  try {
    window.localStorage.setItem(DURABLE_EMPLOYEES_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return clean;
}

export function mirrorUpsertEmployee(
  baseEmployees: Employee[],
  saved: Employee,
  updatedAt = Date.now()
): DurableEmployeesMirror {
  const existing = loadEmployeesDurableMirror();
  const baseList = existing?.employees?.length ? existing.employees : baseEmployees;
  const nextList = [...baseList];
  const idx = nextList.findIndex((e) => e.id === saved.id);
  if (idx >= 0) {
    nextList[idx] = { ...nextList[idx], ...saved };
  } else {
    nextList.push(saved);
  }
  if (saved.isServerAccount || saved.role === 'Akun Server') {
    for (let i = 0; i < nextList.length; i++) {
      if (nextList[i].id !== saved.id) {
        nextList[i] = { ...nextList[i], isServerAccount: false };
      }
    }
  }
  const deletedEmployeeIds = (existing?.deletedEmployeeIds || []).filter((id) => id !== saved.id);
  return saveEmployeesDurableMirror(nextList, deletedEmployeeIds, updatedAt);
}

export function mirrorDeleteEmployee(
  baseEmployees: Employee[],
  deletedId: string,
  updatedAt = Date.now()
): DurableEmployeesMirror {
  const existing = loadEmployeesDurableMirror();
  const baseList = existing?.employees?.length ? existing.employees : baseEmployees;
  const target = baseList.find((e) => e.id === deletedId);
  const nextList = baseList
    .filter((e) => e.id !== deletedId)
    .map((e) => (e.parentId === deletedId ? { ...e, parentId: target?.parentId || '' } : e));
  const deletedEmployeeIds = normalizeIds([...(existing?.deletedEmployeeIds || []), deletedId]);
  return saveEmployeesDurableMirror(nextList, deletedEmployeeIds, updatedAt);
}
