import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ArrowUUpLeftIcon,
  GooglePlayLogoIcon,
  HeartbeatIcon,
  SneakerMoveIcon,
  XIcon,
} from "phosphor-react-native";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { useTheme } from "../theme/ThemeContext";
import { font, withAlpha, type Palette } from "../theme/tokens";
import { useHealthProvider } from "./HealthContext";
import { useNoticeTurn } from "../components/NoticeSlot";
import { LiveHealthCheck } from "./LiveHealthCheck";
import { openHealthConnectInPlay } from "./noHealthConnect";

// An Android phone without a usable Health Connect (IHC1-4 on the design
// canvas, Steve, Dec 2026: "The mockup looks great"). Hound shows no step
// numbers then (noHealthConnect.ts); this card says why and how to get it:
// Google Play's Health Connect page, Samsung Health's switch, then back in
// Hound, which looks again by itself (HealthContext) and asks for Steps.
export function HealthConnectCard() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const missing = health.missing;
  const [open, setOpen] = useState(false);
  // Back from Google Play with Health Connect: ask for Steps, then the live
  // check in the same sheet (IHC4).
  const sentToPlay = useRef(false);
  const [connected, setConnected] = useState(false);
  const turn = useNoticeTurn("healthconnect", !!missing);

  useEffect(() => {
    if (missing || !sentToPlay.current) return;
    sentToPlay.current = false;
    setConnected(true);
    setOpen(true);
    health.requestAuthorization().catch(() => {});
  }, [missing, health]);

  const getIt = () => {
    sentToPlay.current = true;
    openHealthConnectInPlay();
  };

  const sheet = (
    <Modal
      visible={open}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setOpen(false)}
    >
      <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Text style={styles.title}>
            {connected ? "Health Connect is here" : "Get Health Connect"}
          </Text>
          <Pressable
            onPress={() => setOpen(false)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <XIcon size={20} color={withAlpha(colors.text, 0.65)} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          {connected && !missing ? (
            <>
              <LiveHealthCheck health={health} place="health_data" />
              <Button
                label="Back to Today"
                variant="primary"
                block
                onPress={() => setOpen(false)}
              />
            </>
          ) : (
            <>
              <Step
                n={1}
                icon={
                  <GooglePlayLogoIcon
                    size={30}
                    color={colors.green}
                    weight="fill"
                  />
                }
                title="Install Health Connect"
                line="Says Update? Tap that."
                styles={styles}
              />
              <Step
                n={2}
                icon={
                  <HeartbeatIcon
                    size={30}
                    color={colors.accent}
                    weight="fill"
                  />
                }
                title="Samsung Health? Turn it on"
                line="Samsung Health → Settings → Health Connect"
                styles={styles}
              />
              <Step
                n={3}
                icon={
                  <SneakerMoveIcon
                    size={30}
                    color={colors.amber}
                    weight="bold"
                  />
                }
                title="Back in Hound, allow Steps"
                line="Hound asks you by itself."
                styles={styles}
              />
              <Button
                label="Open Google Play"
                variant="primary"
                block
                icon={
                  <GooglePlayLogoIcon size={18} color="#fff" weight="fill" />
                }
                onPress={getIt}
              />
              <View style={styles.backRow}>
                <ArrowUUpLeftIcon
                  size={16}
                  color={withAlpha(colors.text, 0.6)}
                />
                <Text style={styles.note}>
                  Come back to Hound. It checks by itself.
                </Text>
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );

  if (!missing || !turn) return connected ? sheet : null;

  const unsupported = missing === "unsupported";
  return (
    <>
      <View style={styles.bar}>
        <SneakerMoveIcon size={18} weight="bold" color={colors.amber} />
        <View style={{ flex: 1 }}>
          <Text style={styles.barTitle}>Hound can’t see your steps yet</Text>
          <Text style={styles.barLine}>
            {unsupported
              ? "This phone can’t run Health Connect. Record walks or log workouts in Hound."
              : "This phone needs Health Connect."}
          </Text>
        </View>
        {!unsupported && (
          <Pressable
            onPress={() => setOpen(true)}
            style={styles.button}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Get Health Connect"
          >
            <Text style={styles.buttonText}>Get it</Text>
          </Pressable>
        )}
      </View>
      {sheet}
    </>
  );
}

function Step({
  n,
  icon,
  title,
  line,
  styles,
}: {
  n: number;
  icon: React.ReactNode;
  title: string;
  line: string;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={styles.step}>
      <View style={styles.pic}>
        {icon}
        <View style={styles.num}>
          <Text style={styles.numText}>{n}</Text>
        </View>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.stepTitle}>{title}</Text>
        <Text style={styles.note}>{line}</Text>
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    bar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 10,
      backgroundColor: withAlpha(colors.amber, 0.16),
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: withAlpha(colors.amber, 0.45),
    },
    barTitle: {
      fontFamily: font.headingSemibold,
      fontSize: 13.5,
      color: colors.text,
    },
    barLine: { fontSize: 12, color: withAlpha(colors.text, 0.7) },
    button: {
      minWidth: 64,
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: colors.amber,
    },
    buttonText: { fontFamily: font.heading, fontSize: 13, color: "#1c1b2e" },
    root: { flex: 1, backgroundColor: colors.bg },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 20,
      paddingVertical: 14,
    },
    title: { fontFamily: font.heading, fontSize: 20, color: colors.text },
    body: { paddingHorizontal: 20, paddingBottom: 32, gap: 14 },
    step: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      padding: 14,
      borderRadius: 16,
      backgroundColor: colors.surface,
    },
    pic: {
      width: 56,
      height: 56,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: withAlpha(colors.text, 0.06),
    },
    num: {
      position: "absolute",
      top: -6,
      left: -6,
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.accent,
    },
    numText: { fontFamily: font.heading, fontSize: 12, color: "#fff" },
    stepTitle: {
      fontFamily: font.headingSemibold,
      fontSize: 15,
      color: colors.text,
    },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    backRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
    },
  });
}
