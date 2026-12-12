import { Redirect, useLocalSearchParams } from 'expo-router';

export default function ChatRedirect() {
  const { question } = useLocalSearchParams<{ question?: string }>();
  return <Redirect href={{ pathname: '/(tabs)/assistant', params: { question } }} />;
}
