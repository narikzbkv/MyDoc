import { router } from 'expo-router';

import { useApi, useClinics } from '@/lib/auth';
import type { Protocol } from '@/lib/types';
import { Empty, ErrorState, Loading, Notice, Screen } from '@/ui/components';
import { ClinicSwitcher, ProtocolCard } from '@/ui/domain';

export default function Records() {
  const clinics = useClinics('patient');
  const q = useApi<Protocol[]>('/patient/protocols', { refetchOnFocus: true });
  const clinic = clinics.selected;
  const list = (q.data ?? []).filter((p) => p.branchId === clinic?.id);

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
      <ClinicSwitcher clinics={clinics.list} selectedId={clinic?.id} onSelect={clinics.select} />
      <Notice text="Протоколы приёмов, заключения, рекомендации и назначения врачей. Документы доступны только для просмотра." />
      {q.loading ? <Loading text="Загружаем медкарту…" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data && !list.length ? <Empty icon="document-outline" title="Документов пока нет" text={clinic ? `Клиника: ${clinic.name}` : undefined} /> : null}
      {list.map((p) => (
        <ProtocolCard key={p.id} p={p} onPress={() => router.push(`/protocol/${p.id}`)} />
      ))}
    </Screen>
  );
}
