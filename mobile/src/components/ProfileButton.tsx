import { router } from "expo-router";
import { IconButton } from "./IconButton";

/** Naar je foto, je plaats en je account. Staat rechtsboven op elk hoofdscherm behalve het rek. */
export const ProfileButton = () => <IconButton icon="profile" accessibilityLabel="Jij: foto, plaats en account" onPress={() => router.push("/profile")} />;
