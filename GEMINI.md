# My_Mail — Engineering & Liquid Glass AGSL v7 Guide

## Tech Stack & Environment
- **App:** My Mail (`com.mail.my` / `com.mail.my.dev`), built & developed directly on Android in Termux (`~/My_Mail`).
- **Runtime:** React 19.3, React Native 0.88.2 (Fabric New Architecture), Expo ~58.1.5 (`expo-dev-client`), Reanimated 4.7, Gesture Handler 3.3, Zustand, SQLite, TypeScript 6.0.
- **Native Engine:** Android 13+ (API 33+) 120Hz Hardware-Accelerated AGSL Shaders (`modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/`):
  1. `LiquidGlassModule.kt` (`engineVersion = 7`): `LiquidGlassBackdropView`, `LiquidGlassSurfaceView` (Option C optical refraction, `rgba`/hex `parseTint`, `BackdropAware` registry), `LiquidGlassMorphBridgeView`.
  2. `LiquidGlassControlModule.kt`: Self-contained AGSL control renderer (`Switch`, `RangeSlider`, `Checkbox`) — draws track, fill, analytical checkmark, and 1:1 optical magnifying lens in a single GPU pass.
  3. `LiquidGlassMetaballModule.kt`: 5-shape SDF metaball compositor (`sminQuad`) with 6 choreography modes: `droplet_merge`, `neck_stretch`, `unfold_morph`, `grow_morph`, `pinch_right`, `bud_row`.
  4. `LiquidGlassWaveModule.kt`: Distortion Wave Sweep (`vertical`/`horizontal`/`center`, full-scene `revealMode`), Ambient Aurora Rim (`AURORA_RIM_AGSL`), and Page Gather & Outward Ripple (`GATHER_RIPPLE_AGSL`).
  5. `HyperIslandHelper.kt`, `AppIconHelper.kt`, `MailDocumentHelpers.kt`: Must remain 100% intact.

## Critical Rules (NEVER VIOLATE)
1. **TypeScript 6 / RN 0.88 Safety:**
   - NEVER use `StyleSheet.absoluteFillObject` (use `StyleSheet.absoluteFill` or explicit `{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }`).
   - NEVER use `useRef<View>(null)` or `useRef<ScrollView>(null)` — always use `useRef<React.ComponentRef<typeof View>>(null)`.
   - ALWAYS run `npx tsc --noEmit` after edits and guarantee **0 TypeScript errors**.
2. **Native Backdrop & Touch Rules:**
   - Any `LiquidGlassSurface` / `LiquidGlassControlView` / `LiquidGlassMetaballView` MUST be a **sibling ABOVE** its `<LiquidGlassBackdrop groupId="...">` (NEVER a descendant, or `!isDescendantOf(backdrop)` falls back to flat gray).
   - Never nest one `<LiquidGlassBackdrop>` inside another `<LiquidGlassBackdrop>`.
   - Wrap native `ExpoView` overlays inside `<View pointerEvents="none" collapsable={false}>` so Fabric `TouchTargetHelper` never swallows taps.
   - Use `Gesture.Exclusive(Gesture.Tap(), Gesture.Pan().minDistance(6))` on interactive controls so 1-tap always fires cleanly on Android alongside drag gestures.
   - Keep springs critically damped (`damping: 26..28`, NO `scaleX`/`scaleY` jelly wobble or `rotateZ` text tilt).
   - Use `GlassPortalProvider` / `GlassPortalHost` / `GlassOverlayPortal` for same-window overlays (avoid nested `<Modal>` inside `<Modal>`).
3. **JS-Only vs APK Build Workflow:**
   - Edits under `src/` require **NO APK rebuild** — test live in 2s with `npx expo start --dev-client`.
   - Only edits under `modules/liquid-glass/android/**/*.kt` require pushing to `main` for a GitHub Actions Dev APK build.
4. **Preserve Core Mail Functionality:**
   - Never break IMAP/SMTP sync, SQLite database (`src/db/database.ts`), `mailStore`, `InboxScreen`, `MailboxesScreen`, `ThreadReaderModal`, `ComposeSheetModal`, `AccountOnboardingScreen`, or `SettingsScreen`.

## Current Status & Next Tasks
- **Completed (through Pass 75):** Unified AGSL Engine v7, website-grade `Liquid Glass Studio` (`Settings -> Liquid Glass Studio`), 3D `GlassDateReel`, `GlassTabBar`, `GlassTabs`, `GlassBadge`, `GlassAccordion`, `GlassToaster`, `GlassSelect`/`DropdownMenu`/`Popover`/`Menu`/`Input`/`Search` metaballs, calibrated `Switch`/`Checkbox` AGSL shaders, full-scene radial wave `WelcomeGlassScreen`.
- **Next Phase:** Progressively apply these polished v7 components across the live mail app screens (`InboxScreen`, `MailboxesScreen`, `ThreadReaderModal`, `ComposeSheetModal`, `SettingsScreen`) using JS-only live reloads while keeping 120Hz fluidity and zero regressions.
