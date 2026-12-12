import { Tabs } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { UtensilsCrossed, BarChart3, Settings } from "lucide-react-native";
import { AdminSessionProvider } from "../lib/AdminSessionContext";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AdminSessionProvider>
        <Tabs screenOptions={{
          headerShown: false,
          tabBarStyle: { backgroundColor: "#0F172A", borderTopColor: "#1E293B" },
          tabBarActiveTintColor: "#10B981",
          tabBarInactiveTintColor: "#94A3B8",
        }}>
          <Tabs.Screen name="index" options={{ title: "Take Orders", tabBarIcon: ({ color, size }) => <UtensilsCrossed color={color} size={size} /> }} />
          <Tabs.Screen name="analytics" options={{ title: "Analytics", tabBarIcon: ({ color, size }) => <BarChart3 color={color} size={size} /> }} />
          <Tabs.Screen name="setup" options={{ title: "Setup", tabBarIcon: ({ color, size }) => <Settings color={color} size={size} /> }} />
        </Tabs>
      </AdminSessionProvider>
    </SafeAreaProvider>
  );
}
