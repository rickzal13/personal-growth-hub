'use client';

import { createContext, useContext, useState } from 'react';
import type { AiAccessStatus, AuthUser } from '@/lib/types';

interface UserContextValue {
  user: AuthUser;
  canUseAi: boolean;
  aiStatus: AiAccessStatus;
  setAiStatus: (status: AiAccessStatus) => void;
}

const UserContext = createContext<UserContextValue | null>(null);

export function UserProvider({
  initialUser,
  children,
}: {
  initialUser: AuthUser;
  children: React.ReactNode;
}) {
  const [aiStatus, setAiStatus] = useState<AiAccessStatus>(
    initialUser.role === 'super_admin'
      ? 'approved'
      : initialUser.ai_access_status
  );

  const canUseAi =
    initialUser.role === 'super_admin' || aiStatus === 'approved';

  return (
    <UserContext.Provider
      value={{ user: initialUser, canUseAi, aiStatus, setAiStatus }}
    >
      {children}
    </UserContext.Provider>
  );
}

export function useCurrentUser(): UserContextValue {
  const ctx = useContext(UserContext);
  if (!ctx) {
    throw new Error('useCurrentUser must be used within UserProvider.');
  }
  return ctx;
}
