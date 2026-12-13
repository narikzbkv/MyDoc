import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { storage } from './storage';

/**
 * Быстрый вход: 4-значный код и Face ID / отпечаток при открытии приложения.
 * Это не авторизация в MyDoc (сессия уже есть), а локальная защита устройства.
 * Код хранится только в виде соли и SHA-256 в защищённом хранилище (Keychain / Keystore).
 */

const PIN_KEY = 'pin';
const BIO_KEY = 'bio';
const LOCK_AFTER_MS = 2 * 60_000;
export const MAX_ATTEMPTS = 5;

interface LockState {
  ready: boolean;
  hasPin: boolean;
  locked: boolean;
  bioEnabled: boolean;
  bioAvailable: boolean;
  bioLabel: string;
  attemptsLeft: number;
  setPin: (pin: string) => Promise<void>;
  verifyPin: (pin: string) => Promise<boolean>;
  unlockWithBio: () => Promise<boolean>;
  setBioEnabled: (v: boolean) => Promise<boolean>;
  clear: () => Promise<void>;
}

const Ctx = createContext<LockState | null>(null);

const hash = (salt: string, pin: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);

export function LockProvider({ children, active }: { children: ReactNode; active: boolean }) {
  const [ready, setReady] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [locked, setLocked] = useState(false);
  const [bioEnabled, setBio] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioLabel, setBioLabel] = useState('Face ID');
  const [attemptsLeft, setAttempts] = useState(MAX_ATTEMPTS);
  const bgAt = useRef<number | null>(null);

  useEffect(() => {
    (async () => {
      const [pin, bio] = await Promise.all([storage.get(PIN_KEY), storage.get(BIO_KEY)]);
      setHasPin(Boolean(pin));
      setLocked(Boolean(pin)); // холодный старт — всегда спрашиваем код
      setBio(bio === '1');
      if (Platform.OS !== 'web') {
        try {
          const [hw, enrolled, types] = await Promise.all([
            LocalAuthentication.hasHardwareAsync(),
            LocalAuthentication.isEnrolledAsync(),
            LocalAuthentication.supportedAuthenticationTypesAsync(),
          ]);
          setBioAvailable(hw && enrolled);
          const face = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
          setBioLabel(face ? (Platform.OS === 'ios' ? 'Face ID' : 'распознавание лица') : Platform.OS === 'ios' ? 'Touch ID' : 'отпечаток пальца');
        } catch {
          setBioAvailable(false);
        }
      }
      setReady(true);
    })();
  }, []);

  // Повторная блокировка после возврата из фона.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') bgAt.current = Date.now();
      if (st === 'active' && bgAt.current && Date.now() - bgAt.current > LOCK_AFTER_MS && hasPin && active) setLocked(true);
      if (st === 'active') bgAt.current = null;
    });
    return () => sub.remove();
  }, [hasPin, active]);

  const setPin = useCallback(async (pin: string) => {
    const salt = Crypto.randomUUID();
    await storage.set(PIN_KEY, JSON.stringify({ salt, h: await hash(salt, pin) }));
    setHasPin(true);
    setLocked(false);
    setAttempts(MAX_ATTEMPTS);
  }, []);

  const verifyPin = useCallback(async (pin: string) => {
    const raw = await storage.get(PIN_KEY);
    if (!raw) return true;
    const { salt, h } = JSON.parse(raw) as { salt: string; h: string };
    const ok = (await hash(salt, pin)) === h;
    if (ok) {
      setLocked(false);
      setAttempts(MAX_ATTEMPTS);
    } else {
      setAttempts((n) => n - 1);
    }
    return ok;
  }, []);

  const unlockWithBio = useCallback(async () => {
    if (!bioAvailable) return false;
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Вход в MyDoc',
      cancelLabel: 'Ввести код',
      disableDeviceFallback: true,
    });
    if (r.success) {
      setLocked(false);
      setAttempts(MAX_ATTEMPTS);
    }
    return r.success;
  }, [bioAvailable]);

  const setBioEnabled = useCallback(
    async (v: boolean) => {
      if (v) {
        if (!bioAvailable) return false;
        const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Подтвердите, чтобы включить вход по биометрии', cancelLabel: 'Отмена' });
        if (!r.success) return false;
      }
      await storage.set(BIO_KEY, v ? '1' : '0');
      setBio(v);
      return true;
    },
    [bioAvailable],
  );

  const clear = useCallback(async () => {
    await Promise.all([storage.remove(PIN_KEY), storage.remove(BIO_KEY)]);
    setHasPin(false);
    setLocked(false);
    setBio(false);
    setAttempts(MAX_ATTEMPTS);
  }, []);

  const value = useMemo(
    () => ({ ready, hasPin, locked: locked && active, bioEnabled, bioAvailable, bioLabel, attemptsLeft, setPin, verifyPin, unlockWithBio, setBioEnabled, clear }),
    [ready, hasPin, locked, active, bioEnabled, bioAvailable, bioLabel, attemptsLeft, setPin, verifyPin, unlockWithBio, setBioEnabled, clear],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLock() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLock outside LockProvider');
  return v;
}
