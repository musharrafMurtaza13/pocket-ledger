import { Tabs } from 'expo-router';
import { color } from '@/components/theme';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{
      tabBarActiveTintColor: color.brand, tabBarInactiveTintColor: color.soft,
      tabBarIconStyle: { display: 'none' }, tabBarLabelStyle: { fontSize: 13, fontWeight: '600' }, tabBarItemStyle: { justifyContent: 'center' },
      headerTitleStyle: { color: color.ink }, sceneStyle: { backgroundColor: color.page },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Dashboard', tabBarLabel: 'Home' }} />
      <Tabs.Screen name="expenses" options={{ title: 'Personal expenses', tabBarLabel: 'Expenses' }} />
      <Tabs.Screen name="accounts" options={{ title: 'Accounts' }} />
      <Tabs.Screen name="summary" options={{ title: 'Monthly and yearly', tabBarLabel: 'Summary' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
