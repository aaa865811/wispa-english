import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const INVITE_CODE_KEY = 'wispa_invite_code';

type AuthContextType = {
  isReady: boolean;
  hasInviteCode: boolean;
  setAuthenticated: () => void;
  clearAuthenticated: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType>({
  isReady: false,
  hasInviteCode: false,
  setAuthenticated: () => {},
  clearAuthenticated: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const [hasInviteCode, setHasInviteCode] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(INVITE_CODE_KEY).then((code) => {
      setHasInviteCode(!!code);
      setIsReady(true);
    });
  }, []);

  const setAuthenticated = useCallback(() => {
    setHasInviteCode(true);
  }, []);

  const clearAuthenticated = useCallback(async () => {
    await AsyncStorage.removeItem(INVITE_CODE_KEY);
    setHasInviteCode(false);
  }, []);

  return (
    <AuthContext.Provider value={{ isReady, hasInviteCode, setAuthenticated, clearAuthenticated }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
