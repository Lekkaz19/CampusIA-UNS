import { useAppearance } from '../theme/AppearanceProvider';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { limaInstant, limaLabel, limaParts } from '../utils/limaTime';
import { Button, Chip, useCampusStyles } from './CampusUI';

import { workspace } from './WorkspaceUI';
import { BottomSheet } from './OverlayControls';

const pad = (number: number) => String(number).padStart(2, '0');
const months = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', month: 'long', year: 'numeric' });

export function LimaDatePicker({ label, value, setValue, time = false, purpose }: {
  label: string; value?: Date; setValue: (date: Date) => void; time?: boolean; purpose?: 'inicio' | 'vencimiento';
}) {
  const { colors } = useAppearance();
  const styles = useCampusStyles();
  const [panel, setPanel] = useState<'date' | 'time'>();
  const chosen = limaParts(value ?? new Date());
  const [month, setMonth] = useState(() => new Date(Date.UTC(chosen.year, chosen.month)));
  const [hour, setHour] = useState(chosen.hour);
  const [minute, setMinute] = useState(chosen.minute);
  const year = month.getUTCFullYear();
  const index = month.getUTCMonth();
  const first = (month.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  const close = () => setPanel(undefined);

  return <View style={{ gap: 8 }}>
    {purpose && <Text style={styles.meta}>Hora local del Perú</Text>}
    <View style={time ? workspace.fieldRow : styles.wrap}>
      <View style={time ? workspace.field : undefined}>
        {time && <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>{purpose ? 'Fecha de ' + purpose : label}</Text>}
        <Chip icon="calendar-outline" label={value ? limaLabel(value, false) : time ? 'Elegir fecha' : label} onPress={() => {
          setMonth(new Date(Date.UTC(chosen.year, chosen.month)));
          setPanel('date');
        }} />
      </View>
      {time && <View style={workspace.field}>
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>{purpose ? 'Hora de ' + purpose : 'Hora de Lima'}</Text>
        <Chip icon="time-outline" label={value ? pad(chosen.hour) + ':' + pad(chosen.minute) : 'Elegir hora'} onPress={() => {
          setHour(chosen.hour); setMinute(chosen.minute); setPanel('time');
        }} />
      </View>}
    </View>
    <BottomSheet visible={!!panel} title={panel === 'time' ? 'Hora de Lima' : 'Calendario de Lima'} onClose={close}>
      {panel === 'date' && <>
        <View style={styles.wrap}>
          <Chip label="Anterior" onPress={() => setMonth(new Date(Date.UTC(year, index - 1)))} />
          <Text style={{ color: colors.text, alignSelf: 'center' }}>{months.format(month)}</Text>
          <Chip label="Siguiente" onPress={() => setMonth(new Date(Date.UTC(year, index + 1)))} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'].map(day =>
            <Text key={day} style={{ width: '14.28%', textAlign: 'center', color: colors.muted }}>{day}</Text>)}
          {Array.from({ length: first }, (_, empty) => <View key={'empty-' + empty} style={{ width: '14.28%' }} />)}
          {Array.from({ length: count }, (_, offset) => {
            const day = offset + 1;
            return <View key={day} style={{ width: '14.28%', alignItems: 'center', marginVertical: 2 }}>
              <Chip label={String(day)} selected={!!value && chosen.year === year && chosen.month === index && chosen.day === day}
                onPress={() => {
                  setValue(limaInstant(year, index, day, time ? chosen.hour : 0, time ? chosen.minute : 0));
                  close();
                }} />
            </View>;
          })}
        </View>
      </>}
      {panel === 'time' && <>
        <Text style={styles.subtitle}>Hora · {pad(hour)}:{pad(minute)}</Text>
        <View style={styles.wrap}>
          {Array.from({ length: 24 }, (_, value) =>
            <Chip key={value} label={pad(value)} selected={value === hour} onPress={() => setHour(value)} />)}
        </View>
        <Text style={styles.subtitle}>Minutos</Text>
        <View style={styles.wrap}>
          <Chip label="−1 min" onPress={() => setMinute((minute + 59) % 60)} />
          <Chip label="+1 min" onPress={() => setMinute((minute + 1) % 60)} />
          {[0, 15, 30, 45].map(value => <Chip key={value} label={pad(value)}
            selected={minute === value} onPress={() => setMinute(value)} />)}
        </View>
        <Button label="Usar esta hora" onPress={() => {
          setValue(limaInstant(chosen.year, chosen.month, chosen.day, hour, minute));
          close();
        }} />
      </>}
    </BottomSheet>
  </View>;
}
