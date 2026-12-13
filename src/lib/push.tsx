import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { api } from './api';
import { useAuth } from './auth';
import { tr } from './i18n';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }),
  });
}

interface Counts { unread: number; chatUnread: number; latest: number; lastMsg: number; push: boolean }

/**
 * Системные уведомления на телефоне по событиям MyDoc: изменения записей клиникой, лист ожидания,
 * контрольные визиты, новые заключения и сообщения в чатах. Текст нейтральный — без медицинских
 * сведений (ТЗ, п. 10); учитывается настройка «Уведомления в приложении» в профиле.
 */
export function PushBridge() {
  const { user, role } = useAuth();
  const key = user && role ? `push:${role}:${user.phone}` : null;

  useEffect(() => {
    if (Platform.OS === 'web' || !key || !role) return;
    let stopped = false;

    void (async () => {
      const perm = await Notifications.getPermissionsAsync();
      if (!perm.granted && perm.canAskAgain) await Notifications.requestPermissionsAsync();
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', { name: 'MyDoc', importance: AndroidImportance.HIGH });
      }
    })().catch(() => undefined);

    const check = async () => {
      if (stopped) return;
      try {
        const c = await api<Counts>(`/notifications?role=${role}&count=1`);
        const raw = await AsyncStorage.getItem(key);
        const prev = raw ? (JSON.parse(raw) as { latest: number; lastMsg: number }) : null;
        await AsyncStorage.setItem(key, JSON.stringify({ latest: c.latest, lastMsg: c.lastMsg }));
        await Notifications.setBadgeCountAsync(c.unread + c.chatUnread).catch(() => undefined);
        if (!prev || !c.push) return; // первый запуск — только запоминаем, что уже было
        if (c.lastMsg > prev.lastMsg) {
          await Notifications.scheduleNotificationAsync({
            content: { title: 'MyDoc', body: tr('Новое сообщение в чате'), data: { url: '/chats' } },
            trigger: null,
          });
        }
        if (c.latest > prev.latest) {
          await Notifications.scheduleNotificationAsync({
            content: { title: 'MyDoc', body: tr('У вас новое уведомление — откройте приложение'), data: { url: '/notifications' } },
            trigger: null,
          });
        }
      } catch {
        // нет сети — проверим в следующий раз
      }
    };

    void check();
    const t = setInterval(() => void check(), 30_000);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && void check());
    const tap = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string') router.push(url as '/notifications');
    });
    return () => {
      stopped = true;
      clearInterval(t);
      sub.remove();
      tap.remove();
    };
  }, [key, role]);

  return null;
}
