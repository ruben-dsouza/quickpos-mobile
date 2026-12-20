import { Tabs } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { UtensilsCrossed, BarChart3, Settings } from "lucide-react-native";
import { THEME } from "../constants/theme";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <Tabs screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: THEME.tabBar.background, borderTopColor: THEME.tabBar.borderTop },
        tabBarActiveTintColor: THEME.tabBar.activeTint,
        tabBarInactiveTintColor: THEME.tabBar.inactiveTint,
      }}>
        <Tabs.Screen name="index" options={{ title: "Take Orders", tabBarIcon: ({ color, size }) => <UtensilsCrossed color={color} size={size} /> }} />
        <Tabs.Screen name="analytics" options={{ title: "Analytics", tabBarIcon: ({ color, size }) => <BarChart3 color={color} size={size} /> }} />
        <Tabs.Screen name="setup" options={{ title: "Setup", tabBarIcon: ({ color, size }) => <Settings color={color} size={size} /> }} />
      </Tabs>
    </SafeAreaProvider>
  );
}
