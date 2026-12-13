import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as Print from 'expo-print';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';

import { useApi, useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import type { Protocol } from '@/lib/types';
import { Badge, Button, Card, ErrorState, Icon, InfoLine, Loading, Row, Screen, Section, T } from '@/ui/components';
import { ProtocolView } from '@/ui/domain';
import { colors } from '@/ui/theme';
import { tr } from '@/lib/i18n';

function asText(p: Protocol) {
  const lines = [p.title, `${fmtDate(p.date)} · ${p.doctorName} · ${p.branchName}`, ''];
  for (const g of p.groups) {
    const filled = g.fields.filter((f) => f.value?.trim());
    if (!filled.length) continue;
    lines.push(g.name.toUpperCase());
    for (const f of filled) lines.push(`${f.label ? `${f.label}: ` : ''}${f.value}${f.type === 'numbers' && f.unit ? ` ${f.unit}` : ''}`);
    lines.push('');
  }
  return lines.join('\n');
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

/** HTML документа для PDF: шапка клиники, поля протокола, блок подписи врача. */
function asHtml(p: Protocol) {
  const groups = p.groups
    .map((g) => {
      const filled = g.fields.filter((f) => f.value?.trim());
      if (!filled.length) return '';
      return `<h2>${esc(g.name)}</h2>${filled
        .map((f) => `<p>${f.label ? `<b>${esc(f.label)}:</b> ` : ''}${esc(f.value).replace(/\n/g, '<br/>')}${f.type === 'numbers' && f.unit ? ` ${esc(f.unit)}` : ''}</p>`)
        .join('')}`;
    })
    .join('');
  return `<html><head><meta charset="utf-8"/><style>
  body{font-family:-apple-system,Roboto,Arial,sans-serif;color:#13265A;padding:28px;font-size:13px}
  .top{display:flex;justify-content:space-between;border-bottom:3px solid #2457E6;padding-bottom:10px;margin-bottom:18px}
  .logo{font-size:22px;color:#2457E6;font-weight:700} h1{font-size:20px;margin:0 0 6px} h2{font-size:14px;color:#163C9E;margin:16px 0 6px;text-transform:uppercase}
  p{margin:4px 0;line-height:1.45} .muted{color:#5B6E96} .sign{margin-top:36px;display:flex;justify-content:space-between;border-top:1px solid #CBDAF1;padding-top:12px}
  </style></head><body>
  <div class="top"><div class="logo">MyDoc</div><div class="muted">${esc(p.branchName)}</div></div>
  <h1>${esc(p.title)}</h1><p class="muted">${esc(fmtDate(p.date))} · Врач: ${esc(p.doctorName)}</p>${groups}
  <div class="sign"><div>Врач: ${esc(p.doctorName)}<br/><span class="muted">Подпись и печать врача — из MyDoc (PNG)</span></div>
  <div class="muted">Документ сформирован в приложении MyDoc<br/>${p.source === 'mydoc' ? 'Источник: МИС MyDoc' : 'Ожидает синхронизации с МИС'}</div></div>
  </body></html>`;
}

export default function ProtocolScreen() {
  const { id, patientId } = useLocalSearchParams<{ id: string; patientId?: string }>();
  const { role, user } = useAuth();
  const as = role === 'doctor' ? 'doctor' : 'patient';
  const q = useApi<Protocol>(`/protocols/${id}?as=${as}${patientId ? `&patient_id=${patientId}` : ''}`);
  const p = q.data;
  const [pdfBusy, setPdfBusy] = useState(false);

  const downloadPdf = async () => {
    if (!p) return;
    setPdfBusy(true);
    try {
      if (Platform.OS === 'web') {
        await Print.printAsync({ html: asHtml(p) });
      } else {
        const { uri } = await Print.printToFileAsync({ html: asHtml(p) });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: p.title, UTI: 'com.adobe.pdf' });
        }
      }
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: tr(p?.title ? 'Протокол' : 'Загрузка…') }} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        {q.loading && !p ? <Loading /> : null}
        {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
        {p ? (
          <>
            <Card style={{ gap: 8 }}>
              <T variant="h2">{p.title}</T>
              <InfoLine icon="calendar" text={fmtDate(p.date)} color={colors.text} />
              <InfoLine icon="user" text={p.doctorName} color={colors.text} />
              <InfoLine icon="hospital" text={p.branchName} color={colors.text} />
              <Row>
                {p.source === 'mydoc' ? <Badge label="MyDoc" tone="success" /> : <Badge label="Создан в приложении" tone="sky" />}
                {p.source === 'app' && (p as Protocol & { updatedAt?: number }).updatedAt ? <Badge label="Изменён" tone="sky" /> : null}
              </Row>
            </Card>
            <ProtocolView p={p} />
            {p.media?.length ? (
              <Section title="Снимки и видео исследования">
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {p.media.map((m) => (
                    <Pressable key={m.url} onPress={() => void WebBrowser.openBrowserAsync(m.url)} style={{ width: '31.5%', aspectRatio: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.bgDeep, alignItems: 'center', justifyContent: 'center' }}>
                      {m.kind === 'image' ? <Image source={{ uri: m.url }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name={m.kind === 'video' ? 'play' : 'file'} size={34} color={colors.primary} />}
                    </Pressable>
                  ))}
                </View>
              </Section>
            ) : null}
            <Button title="Скачать PDF" icon="download" loading={pdfBusy} onPress={downloadPdf} />
            <Button title="Поделиться текстом" icon="share" variant="secondary" onPress={() => Share.share({ message: asText(p), title: p.title })} />
            {as !== 'doctor' ? (
              <Button title="Объяснить простыми словами" icon="ai" variant="secondary" onPress={() => router.push({ pathname: '/assistant', params: { protocolId: p.id } })} />
            ) : null}
            {as === 'doctor' && p.source === 'app' && p.doctorId === user?.doctorId ? (
              <Button
                title="Редактировать протокол"
                icon="pen"
                variant="ghost"
                onPress={() => router.push({ pathname: '/protocol-new', params: { editId: p.id, patientId: String(p.patientId), branchId: String(p.branchId) } })}
              />
            ) : null}
          </>
        ) : null}
      </Screen>
    </>
  );
}
