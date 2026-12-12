import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import {
  auth,
  db,
  doc,
  onSnapshot,
  setDoc,
  serverTimestamp,
  updateDoc,
  googleProvider,
  githubProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  mapFirebaseUser,
  getAccessToken,
  type AppUser,
} from '../lib/firebase';
import { safeStringify } from '../utils/safeStringify';

export type UserRole = 'student' | 'mentor' | 'recruiter' | 'admin';

export interface UserProfile {
  uid: string;
  role: UserRole;
  displayName: string;
  email: string;
  photoUrl: string;
  [key: string]: any;
}

interface AuthContextType {
  user: AppUser | null;
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithGithub: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

const createFallbackProfile = (appUser: AppUser): UserProfile => {
  try {
    const cached = localStorage.getItem(`user_profile_${appUser.uid}`);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.uid === appUser.uid) {
        return parsed;
      }
    }
  } catch {}

  const isDemoAdmin = localStorage.getItem('demo_admin_bypass') === 'true';
  const savedRole = localStorage.getItem(`user_role_${appUser.uid}`) as UserRole;
  const role: UserRole = savedRole || (isDemoAdmin ? 'admin' : 'student');

  const fallback: UserProfile = {
    uid: appUser.uid,
    role,
    displayName:
      appUser.displayName || (appUser.email ? appUser.email.split('@')[0] : 'Student'),
    email: appUser.email || '',
    photoUrl:
      appUser.photoURL || `https://api.dicebear.com/7.x/avataaars/svg?seed=${appUser.uid}`,
  };

  try {
    localStorage.setItem(`user_profile_${appUser.uid}`, safeStringify(fallback));
  } catch {}

  return fallback;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let unsubscribeProfile: (() => void) | undefined;
    let isMounted = true;

    const unsubscribeAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!isMounted) return;
      const appUser = mapFirebaseUser(fbUser);
      setUser(appUser);
      setError(null);

      if (unsubscribeProfile) {
        try {
          unsubscribeProfile();
        } catch {}
        unsubscribeProfile = undefined;
      }

      if (appUser) {
        const fallback = createFallbackProfile(appUser);
        setProfile(fallback);

        try {
          const userDocRef = doc(db, 'users', appUser.uid);
          unsubscribeProfile = onSnapshot(
            userDocRef,
            async (docSnap) => {
              if (!isMounted) return;
              if (docSnap.exists()) {
                const data = docSnap.data() as UserProfile;

                if (appUser.photoURL && data.photoUrl !== appUser.photoURL) {
                  try {
                    await updateDoc(userDocRef, {
                      photoUrl: appUser.photoURL,
                      updatedAt: serverTimestamp(),
                    });
                    data.photoUrl = appUser.photoURL;
                  } catch {}
                }
                setProfile(data);
                try {
                  localStorage.setItem(`user_profile_${appUser.uid}`, safeStringify(data));
                } catch {}
              } else {
                try {
                  const defaultProfile = {
                    uid: appUser.uid,
                    role: 'student' as UserRole,
                    displayName: fallback.displayName,
                    email: fallback.email,
                    photoUrl: fallback.photoUrl,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  };
                  await setDoc(userDocRef, defaultProfile, { merge: true });
                  setProfile({ ...fallback, role: 'student' });
                } catch {
                  setProfile(fallback);
                }
              }
              setLoading(false);
            },
            async () => {
              try {
                const token = await getAccessToken();
                const res = await fetch(`/api/users/profile/${encodeURIComponent(appUser.uid)}`, {
                  headers: token ? { Authorization: `Bearer ${token}` } : {},
                });
                const json = await res.json();
                if (json?.success && json?.data && isMounted) {
                  setProfile(json.data);
                  localStorage.setItem(`user_profile_${appUser.uid}`, safeStringify(json.data));
                }
              } catch {}
              if (isMounted) setLoading(false);
            }
          );
        } catch {
          if (isMounted) setLoading(false);
        }
      } else {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => {
      isMounted = false;
      unsubscribeAuth();
      if (unsubscribeProfile) {
        try {
          unsubscribeProfile();
        } catch {}
      }
    };
  }, []);

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const signInWithGithub = async () => {
    await signInWithPopup(auth, githubProvider);
  };

  const logout = async () => {
    try {
      localStorage.removeItem('demo_admin_bypass');
      await signOut(auth);
    } catch (err) {
      console.warn('Sign out exception:', err);
    } finally {
      window.location.href = '/';
    }
  };

  return (
    <AuthContext.Provider
      value={{ user, profile, loading, error, signInWithGoogle, signInWithGithub, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
