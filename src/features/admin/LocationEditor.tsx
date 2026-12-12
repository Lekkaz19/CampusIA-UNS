import { themed, useAppearance } from '../../shared/theme/AppearanceProvider';
import { useCampusDialog } from '../../shared/components/CampusDialog';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { accountApi, type CatalogText } from '../../shared/services/account';
import { campusApi } from '../../shared/services/campus';
import { useCampusResource } from '../../shared/hooks/useCampusResource';
import { campusCategoryVisual, campusIcon } from '../catalog/campusCategories';
import { locationName } from '../catalog/catalogEntry';
import { Button, Row, Section, useCampusStyles, Tile } from '../../shared/components/CampusUI';

import { RequestFeedback } from '../catalog/CatalogUI';
import { BottomSheet } from '../../shared/components/OverlayControls';
import { FieldLabel, TextAction } from '../../shared/components/WorkspaceUI';

export function LocationEditor({ fid, token, onClose, onSaved }: {
  fid: number; token: string; onClose: () => void; onSaved: (texts: CatalogText) => void;
}) {
  const theme = useAppearance();
  const { tones, colors } = theme;
  const local = localFor(theme);
  const styles = useCampusStyles();
  const showDialog = useCampusDialog();
  const resource = useCampusResource(fid, campusApi.freshLocation);
  const location = resource.status === 'success' ? resource.data : undefined;
  const [descriptionDraft, setDescription] = useState<string>();
  const [referenceDraft, setReference] = useState<string>();
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const description = descriptionDraft ?? location?.descripcion ?? '';
  const reference = referenceDraft ?? location?.referencia ?? '';
  const changes: Partial<CatalogText> = {};
  if (location && description.trim() !== (location.descripcion ?? '').trim()) changes.descripcion = description.trim();
  if (location && reference.trim() !== (location.referencia ?? '').trim()) changes.referencia = reference.trim();
  const dirty = Object.keys(changes).length > 0;
  const valid = dirty && (changes.descripcion?.length ?? 0) <= 1000 && (changes.referencia?.length ?? 0) <= 500;

  function leave(action: () => void) {
    if (saving.current) return;
    Keyboard.dismiss();
    if (!dirty) { action(); return; }
    showDialog('Cambios sin guardar', '¿Quieres salir y descartar los cambios?', [
      { text: 'Seguir editando', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: action },
    ]);
  }

  async function save() {
    if (!valid || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      onSaved(await accountApi.updateCatalogText(token, fid, changes));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudieron guardar los cambios.');
      setBusy(false);
    } finally {
      saving.current = false;
    }
  }

  function confirm() {
    if (!valid || saving.current) return;
    Keyboard.dismiss();
    showDialog('Guardar cambios', 'Los cambios se mostrarán en la ficha pública del lugar.', [
      { text: 'Seguir editando', style: 'cancel' },
      { text: 'Confirmar guardado', onPress: () => { void save(); } },
    ]);
  }

  const tone = campusCategoryVisual(location?.categoria ?? undefined).tone ?? 'navy';
  return <BottomSheet visible title={preview ? 'Vista previa de la ubicación' : 'Editar ubicación'} onClose={() => leave(onClose)}
    footer={location ? <>
      <Button icon="save-outline" label={busy ? 'Guardando…' : 'Guardar cambios'} disabled={!valid || busy} onPress={confirm} />
      <View style={local.actions}>
        <TextAction label={preview ? 'Volver a editar' : 'Vista previa'} disabled={busy} onPress={() => {
          Keyboard.dismiss(); setPreview(value => !value);
        }} />
        <TextAction label="Cancelar" disabled={busy} onPress={() => leave(onClose)} />
      </View>
    </> : undefined}>
    <RequestFeedback resource={resource} label="Consultando información de la ubicación…" />
    {location && <>
      <View style={[local.heading, { backgroundColor: tones[tone][1] }]}>
        <Tile icon={campusIcon(locationName(location), location.categoria ?? '')} tone={tone} solid />
        <View style={styles.fill}>
          <Text style={styles.rowTitle}>{locationName(location)}</Text>
          <Text style={styles.meta}>{location.categoria ? location.categoria + ' · ' : ''}Campus I</Text>
        </View>
      </View>
      <Section>Información del lugar</Section>
      {preview ? <>
        <FieldLabel>Descripción</FieldLabel>
        <Text style={local.readable}>{(changes.descripcion ?? location.descripcion) || 'Sin descripción'}</Text>
        <FieldLabel>Referencia de ubicación</FieldLabel>
        <Text style={local.readable}>{(changes.referencia ?? location.referencia) || 'Sin referencia'}</Text>
      </> : <>
        <FieldLabel>Descripción</FieldLabel>
        <TextInput multiline style={[styles.input, local.textarea]} maxLength={1000} editable={!busy}
          accessibilityLabel="Descripción" value={description} onChangeText={setDescription}
          placeholder="Describe el lugar" placeholderTextColor={colors.muted} />
        <FieldLabel>Referencia de ubicación</FieldLabel>
        <TextInput multiline style={[styles.input, local.reference]} maxLength={500} editable={!busy}
          accessibilityLabel="Referencia de ubicación" value={reference} onChangeText={setReference}
          placeholder="Escribe una referencia para encontrarlo" placeholderTextColor={colors.muted} />
        <Text style={styles.meta}>Esta información se mostrará en la ficha pública del lugar.</Text>
      </>}
      {!!error && <Text accessibilityLiveRegion="polite" style={{ color: colors.red }}>{error}</Text>}
      <Row icon="eye-outline" title="Consultar ficha pública" detail="Ver la información publicada"
        onPress={() => leave(() => {
          onClose();
          router.push({ pathname: '/place/[id]', params: { id: 'u-' + fid } });
        })} />
    </>}
  </BottomSheet>;
}

const localFor = themed(({ colors }) => StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 10, borderRadius: 13 },
  textarea: { minHeight: 80, maxHeight: 180, textAlignVertical: 'top' },
  reference: { minHeight: 47, maxHeight: 124, textAlignVertical: 'top' },
  readable: { color: colors.text, lineHeight: 21, paddingBottom: 4 },
  actions: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 8 },
}));
