// Loads the access table (access_policy/main) and the person's own extras,
// and answers "can this person do X?" anywhere in the app.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from './AuthContext';
import {
  atLeast, levelFor, setCurrentAccess,
  type AccessLevel, type AccessMatrix, type AccessOverrides, type ModuleId,
} from '../config/accessModules';

type AccessApi = {
  level: (m: ModuleId) => AccessLevel;
  can: (m: ModuleId, need?: AccessLevel) => boolean;
  matrix: AccessMatrix | null;
  ready: boolean;
};

const AccessContext = createContext<AccessApi>({ level: () => 'none', can: () => false, matrix: null, ready: false });

export function AccessProvider({ children }: { children: ReactNode }) {
  const { user, dbUser } = useAuth();
  const [matrix, setMatrix] = useState<AccessMatrix | null>(null);
  const [ready, setReady] = useState(false);
  const overrides = ((dbUser as unknown as { access_overrides?: AccessOverrides })?.access_overrides) || null;

  useEffect(() => {
    if (!user || !db) return;
    return onSnapshot(
      doc(db, 'access_policy', 'main'),
      (snap) => { setMatrix(snap.exists() ? ((snap.get('matrix') as AccessMatrix) || null) : null); setReady(true); },
      () => setReady(true)
    );
  }, [user]);

  // Plain helpers such as canAccessRoute read this copy.
  setCurrentAccess(matrix, overrides && Object.keys(overrides).length ? overrides : null);

  const api = useMemo<AccessApi>(() => {
    const role = dbUser?.role;
    const level = (m: ModuleId) => levelFor(m, role, matrix, overrides);
    return { level, can: (m, need = 'view') => atLeast(level(m), need), matrix, ready };
  }, [dbUser?.role, matrix, overrides, ready]);

  return <AccessContext.Provider value={api}>{children}</AccessContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAccess = () => useContext(AccessContext);
