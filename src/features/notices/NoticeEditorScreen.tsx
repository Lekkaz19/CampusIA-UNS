import { useAppearance } from '../../shared/theme/AppearanceProvider';
import { useCampusDialog } from '../../shared/components/CampusDialog';
import { useLocalSearchParams, useNavigation, usePreventRemove, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import { noticeApi } from './noticeService';
import type { Notice, NoticeCategory, NoticeDraft } from './types';
import { adminApi } from '../admin/admin';
import { catalogApi } from '../catalog/catalogService';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { RequestFeedback } from '../catalog/CatalogUI';
import { Button, Empty, Page, Row, useCampusStyles } from '../../shared/components/CampusUI';

import { LimaDatePicker } from '../../shared/components/LimaDatePicker';
import { SelectionOption, type SelectionVisual } from '../catalog/FilterSheet';
import { BottomSheet } from '../../shared/components/OverlayControls';
import { NoticePreviewSheet } from './NoticePreviewSheet';
import { OriginPicker } from '../navigation/OriginPicker';
import { FieldLabel, TextAction, WorkspaceHeading } from '../../shared/components/WorkspaceUI';
import { limaExpiry, limaLabel } from '../../shared/utils/limaTime';
import { locationName } from '../catalog/catalogEntry';
import { noticeCategories, noticeLabels, noticeVisual } from './noticePresentation';
import { canManageNotices, useCampus } from '../auth/session';

const locationsRequest = (_key: string, signal: AbortSignal) => catalogApi.locations(signal);
const detail = (key: string, signal: AbortSignal) => {
  const [id, token] = JSON.parse(key) as string[];
  return adminApi.notice(id, token, signal);
};

const durations = { none: 'Sin vencimiento', hour: 'Una hora', end: 'Hasta el final del día',
  day: '24 horas', week: 'Una semana', custom: 'Fecha personalizada' } as const;
type Duration = keyof typeof durations;
const durationVisual: Record<Duration, SelectionVisual> = {
  none: { icon: 'infinite-outline' }, hour: { icon: 'hourglass-outline' }, end: { icon: 'moon-outline' },
  day: { icon: 'today-outline' }, week: { icon: 'calendar-outline' }, custom: { icon: 'calendar-number-outline' },
};
const importanceVisual = [
  { icon: 'flag-outline', tone: 'navy' }, { icon: 'star-outline', tone: 'amber' }, { icon: 'alert-circle-outline', tone: 'red' },
] as const satisfies readonly SelectionVisual[];
const importanceLabels = ['Normal', 'Destacada', 'Alta'] as const;

export default function NoticeEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { token, role } = useCampus();
  const allowed = canManageNotices(role) ? token : undefined;
  const record = useCampusResource(allowed && id ? JSON.stringify([id, allowed]) : undefined, detail);
  if (!allowed) return <Page header><Empty title="Nuevo aviso" detail="Se requiere una cuenta autorizada." /></Page>;
  if (id && record.status !== 'success') return <Page header><RequestFeedback resource={record} label="Cargando aviso…" /></Page>;
  if (record.status === 'success' && record.data.estado === 'retirado') {
    return <Page header><Empty title="Aviso retirado" detail="Consulta su información en Gestión de avisos." /></Page>;
  }
  return <NoticeForm key={id ?? 'new'} token={allowed} notice={record.status === 'success' ? record.data : undefined} />;
}

function NoticeForm({ token, notice }: { token: string; notice?: Notice }) {
  const { colors } = useAppearance();
  const styles = useCampusStyles();
  const showDialog = useCampusDialog();
  const router = useRouter();
  const navigation = useNavigation();
  const locations = useCampusResource('locations', locationsRequest);
  const records = locations.status === 'success' ? locations.data : [];
  const [id, setId] = useState(notice?.id);
  const [title, setTitle] = useState(notice?.titulo ?? '');
  const [description, setDescription] = useState(notice?.descripcion ?? '');
  const [category, setCategory] = useState<NoticeCategory>(notice?.categoria ?? 'comunicado');
  const [importance, setImportance] = useState(notice?.importancia ?? 0);
  const [fid, setFid] = useState<number | null>(notice?.fid ?? null);
  const [scheduled, setScheduled] = useState(!!notice?.inicio && !notice.inicio_al_publicar && new Date(notice.inicio) > new Date());
  const [starts, setStarts] = useState(notice?.inicio ? new Date(notice.inicio) : undefined);
  const [expires, setExpires] = useState(notice?.vence ? new Date(notice.vence) : undefined);
  const [duration, setDuration] = useState<Duration>(notice?.duracion ?? (notice?.vence ? 'custom' : 'none'));
  const [publicationEdited, setPublicationEdited] = useState(false);
  const [additional, setAdditional] = useState(false);
  const [sheet, setSheet] = useState<'category' | 'duration' | 'publication' | 'importance' | 'preview'>();
  const [preview, setPreview] = useState<NoticeDraft & { inicio: string }>();
  const submitting = useRef<'confirmando' | 'guardando' | undefined>(undefined);
  const [progress, setProgress] = useState<'Guardando…' | 'Publicando…'>();
  const busy = !!progress;
  const [error, setError] = useState('');
  const place = records.find(row => row.fid === fid);
  const published = notice?.estado === 'publicado';
  const signature = JSON.stringify([title, description, category, importance, fid, scheduled, starts, expires, duration]);
  const baseline = useRef(signature);
  const [discarded, setDiscarded] = useState(false);
  const allowExit = usePreventRemove(!discarded && (busy || signature !== baseline.current), ({ repeat }) => {
    if (busy) return;
    showDialog('Cambios sin guardar', '¿Quieres salir del editor y descartar los cambios?', [
      { text: 'Seguir editando', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => { setDiscarded(true); repeat(); } },
    ]);
  });

  function leave() {
    if (navigation.canGoBack()) router.back();
    else router.replace('/manage-notices');
  }

  function prepare(publish: boolean) {
    const now = new Date();
    const preserve = !!notice?.inicio && !publish && !publicationEdited;
    const start = published ? starts ?? now : preserve ? new Date(notice.inicio!) : scheduled ? starts : now;
    const preserveExpiry = preserve && duration === (notice.duracion ?? (notice.vence ? 'custom' : 'none')) &&
      expires?.getTime() === (notice.vence ? Date.parse(notice.vence) : undefined);
    const end = preserveExpiry ? expires : duration === 'none' ? undefined : duration === 'custom' ? expires : start && limaExpiry(start, duration);
    let problem = '';
    if (title.trim().length < 2) problem = 'Ingresa un título de al menos dos caracteres.';
    else if (description.trim().length < 2) problem = 'Ingresa una descripción de al menos dos caracteres.';
    else if (!start) problem = 'Selecciona la fecha y hora de inicio.';
    else if (publish && scheduled && start <= now) problem = 'Elige una fecha y hora de inicio futuras.';
    else if (duration === 'custom' && !end) problem = 'Selecciona la fecha y hora de vencimiento.';
    else if (end && end <= start) problem = 'El vencimiento debe ser posterior al inicio.';
    setError(problem);
    if (problem || !start) return;
    return { titulo: title.trim(), descripcion: description.trim(), categoria: category, fid,
      inicio: start.toISOString(), vence: end?.toISOString() ?? null, importancia: importance,
      inicio_al_publicar: preserve ? notice.inicio_al_publicar : !published && !scheduled,
      duracion: duration === 'none' || duration === 'custom' ? null : duration } satisfies NoticeDraft;
  }

  async function save(data: NoticeDraft, publish: boolean) {
    if (submitting.current !== 'confirmando') return;
    submitting.current = 'guardando';
    Keyboard.dismiss();
    setProgress('Guardando…');
    try {
      const saved = await noticeApi.saveNotice(token, data, id);
      setId(saved.id);
      baseline.current = signature;
      if (publish) {
        setProgress('Publicando…');
        await noticeApi.noticeStatus(token, saved.id, 'publicado');
      }
      setDiscarded(true);
      allowExit();
      leave();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo guardar el aviso.');
    } finally { submitting.current = undefined; setProgress(undefined); }
  }

  function submit(publish: boolean) {
    if (submitting.current) return;
    const data = prepare(publish);
    if (!data) return;
    submitting.current = 'confirmando';
    if (!publish && !published) { void save(data, false); return; }
    const action = published ? 'Guardar cambios' : scheduled ? 'Programar aviso' : 'Publicar aviso';
    const cancel = () => { if (submitting.current === 'confirmando') submitting.current = undefined; };
    showDialog(action, data.titulo + (published ? '\n\nSe actualizará el aviso existente.'
      : '\n\nEl aviso estará disponible según su fecha de publicación.'), [
      { text: 'Cancelar', style: 'cancel', onPress: cancel }, { text: published ? 'Guardar cambios' : scheduled ? 'Programar' : 'Publicar', onPress: () => { void save(data, publish); } },
    ], { onDismiss: cancel, icon: 'send-outline' });
  }

  return <Page header>
    <WorkspaceHeading title={notice ? 'Editar aviso' : 'Nuevo aviso'} detail="Comparte información con la comunidad" icon="megaphone-outline" />
    <View pointerEvents={busy ? 'none' : 'auto'} style={{ gap: 9 }}>
      <FieldLabel>Título</FieldLabel>
      <TextInput style={styles.input} placeholderTextColor={colors.muted} accessibilityLabel="Título obligatorio"
        placeholder="Escribe un título" value={title} onChangeText={setTitle} maxLength={120} editable={!busy} />
      <FieldLabel>Descripción</FieldLabel>
      <TextInput style={[styles.input, { minHeight: 76, textAlignVertical: 'top' }]} placeholderTextColor={colors.muted}
        accessibilityLabel="Descripción obligatoria" placeholder="¿Qué necesita saber la comunidad?"
        value={description} onChangeText={setDescription} maxLength={1500} multiline editable={!busy} />
      <Row title="Categoría" detail={noticeLabels[category]} {...noticeVisual[category]}
        onPress={() => { Keyboard.dismiss(); setSheet('category'); }} />
      <RequestFeedback resource={locations} label="Cargando ubicaciones…" />
      {!!records.length && <OriginPicker locations={records} mode="catalog" origin={place} onSelect={setFid}
        label="Ubicación vinculada" subtitle={place?.nombre ?? (fid ? 'Ubicación seleccionada' : 'Sin ubicación')}
        onClear={fid !== null ? () => setFid(null) : undefined} />}
      <Row title="Publicación" icon="calendar-outline" tone="navy"
        detail={published ? notice.inicio && new Date(notice.inicio) > new Date() ? 'Programada · ' + limaLabel(new Date(notice.inicio))
          : notice.publicado ? 'Publicada · ' + limaLabel(new Date(notice.publicado)) : 'Publicada'
          : scheduled ? 'Programar para después' : 'Ahora'}
        onPress={published ? undefined : () => { Keyboard.dismiss(); setSheet('publication'); }} />
      {!published && scheduled && <LimaDatePicker label="Inicio" purpose="inicio" value={starts}
        setValue={date => { setStarts(date); setPublicationEdited(true); }} time />}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: additional }}
        onPress={() => setAdditional(!additional)} style={[styles.row, { justifyContent: 'space-between', minHeight: 44 }]}>
        <Text style={styles.rowTitle}>Opciones adicionales</Text>
        <Text style={styles.meta}>{additional ? 'Ocultar' : 'Mostrar'}</Text>
      </Pressable>
      {additional && <View style={{ gap: 8, paddingLeft: 10, borderLeftWidth: 2, borderColor: colors.border }}>
        {published && <LimaDatePicker label="Inicio de publicación" purpose="inicio" value={starts}
          setValue={date => { setStarts(date); setPublicationEdited(true); }} time />}
        <Row title="Importancia" detail={importanceLabels[importance]} icon="flag-outline" tone="navy" onPress={() => setSheet('importance')} />
        <Row title="Vencimiento" detail={durations[duration]} icon="time-outline" tone="navy" onPress={() => setSheet('duration')} />
        {duration === 'custom' && <LimaDatePicker label="Vencimiento" purpose="vencimiento" value={expires} setValue={setExpires} time />}
      </View>}
    </View>
    {!!error && <Text accessibilityLiveRegion="polite" style={{ color: colors.red }}>{error}</Text>}
    <Button label={progress ?? (published ? 'Guardar cambios' : scheduled ? 'Programar aviso' : 'Publicar aviso')}
      icon="send-outline" busy={busy} onPress={() => submit(!published)} />
    <View style={[styles.wrap, { justifyContent: 'center' }]}>
      {!published && <TextAction label="Guardar borrador" disabled={busy} onPress={() => submit(false)} />}
      <TextAction label="Vista previa" disabled={busy} onPress={() => {
        const data = prepare(!published);
        if (data) { Keyboard.dismiss(); setPreview(data); setSheet('preview'); }
      }} />
      <TextAction label="Cancelar" disabled={busy} onPress={leave} />
    </View>
    <BottomSheet visible={!!sheet && sheet !== 'preview'} title={sheet && sheet !== 'preview' ? { category: 'Categoría', duration: 'Vencimiento', importance: 'Importancia',
      publication: 'Publicación' }[sheet] : 'Aviso'} onClose={() => setSheet(undefined)}>
      {sheet === 'category' && noticeCategories.map(value => <SelectionOption key={value} label={noticeLabels[value]}
        appearance={noticeVisual[value]} description={noticeVisual[value].description} selected={category === value}
        onPress={() => { setCategory(value); setSheet(undefined); }} />)}
      {sheet === 'publication' && [false, true].map(value => <SelectionOption key={String(value)}
        label={value ? 'Programar para después' : 'Publicar ahora'} appearance={{ icon: value ? 'calendar-outline' : 'send-outline' }}
        selected={scheduled === value} onPress={() => {
          if (scheduled !== value) setPublicationEdited(true);
          setScheduled(value); setSheet(undefined);
        }} />)}
      {sheet === 'importance' && importanceLabels.map((value, index) => <SelectionOption key={value} label={value}
        appearance={importanceVisual[index]} selected={importance === index} onPress={() => { setImportance(index); setSheet(undefined); }} />)}
      {sheet === 'duration' && (Object.keys(durations) as Duration[]).map(value =>
        <SelectionOption key={value} label={durations[value]} appearance={durationVisual[value]} selected={duration === value} onPress={() => { setDuration(value); setSheet(undefined); }} />)}
    </BottomSheet>
    <NoticePreviewSheet visible={sheet === 'preview'} preview={preview} published={published} testNotice={notice?.prueba ?? false}
      location={place ? locationName(place) : undefined} onClose={() => setSheet(undefined)} />
  </Page>;
}
