import { Text } from 'react-native';
import { useCampus } from '../auth/session';
import { Button, colors } from '../../shared/components/CampusUI';

export function ActivityFeedback() {
  const { activity } = useCampus();
  if (!activity.problem) return null;
  return <>
    <Text style={{ color: colors.red }} accessibilityLiveRegion="polite">{activity.problem.message}</Text>
    <Button label="Reintentar actividad" compact secondary onPress={activity.problem.retry} />
  </>;
}
