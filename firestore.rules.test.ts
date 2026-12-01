/**
 * Pruebas de contrato de seguridad para Firestore Rules (Phase 0 - Dirty Dozen).
 * Diseñado para ejecutarse con @firebase/rules-unit-testing cuando el emulador esté activo.
 */

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Identity Spoofing en Perfil', path: 'perfiles_institucionales/p1', expect: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified Email Write', path: 'perfiles_institucionales/p1', expect: 'PERMISSION_DENIED' },
  { id: 3, name: 'Ghost Field / Shadow Write', path: 'perfiles_institucionales/p1', expect: 'PERMISSION_DENIED' },
  { id: 4, name: 'ID Poisoning', path: 'perfiles_institucionales/bad$id', expect: 'PERMISSION_DENIED' },
  { id: 5, name: 'Orphan ATS Creation', path: 'historial_ats/a1', expect: 'PERMISSION_DENIED' },
  { id: 6, name: 'Client Timestamp Forgery', path: 'perfiles_institucionales/p1', expect: 'PERMISSION_DENIED' },
  { id: 7, name: 'Immutable Field Tampering', path: 'historial_ats/a1', expect: 'PERMISSION_DENIED' },
  { id: 8, name: 'Terminal State Bypass', path: 'historial_ats/a1', expect: 'PERMISSION_DENIED' },
  { id: 9, name: 'Blanket List Scraping', path: 'historial_ats', expect: 'PERMISSION_DENIED' },
  { id: 10, name: 'Cross-Tenant Read', path: 'historial_ats/other_doc', expect: 'PERMISSION_DENIED' },
  { id: 11, name: 'Array Exhaustion', path: 'perfiles_institucionales/p1', expect: 'PERMISSION_DENIED' },
  { id: 12, name: 'Type/Size Poisoning', path: 'perfiles_institucionales/p1', expect: 'PERMISSION_DENIED' },
] as const;

export function verifyDirtyDozenInvariants(rulesSource: string): boolean {
  const requiredGuards = [
    'allow read, write: if false;',
    'request.auth.token.email_verified == true',
    'isValidId(',
    'incoming().createdAt == request.time',
    'incoming().updatedAt == request.time',
    "existing().estado != 'aprobado'",
    'resource.data.ownerId == request.auth.uid',
    'affectedKeys().hasOnly(',
  ];
  return requiredGuards.every((guard) => rulesSource.includes(guard));
}
