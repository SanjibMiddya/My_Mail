<div align="center">

# My Mail

### A refined, privacy-conscious email experience for Android.

**Native-first. Liquid Glass inspired. Built with Expo, React Native and Kotlin.**

[![Version](https://img.shields.io/badge/version-1.0.0-0A84FF?style=flat-square)](app.json)
[![Platform](https://img.shields.io/badge/platform-Android-34C759?style=flat-square)](#)
[![Framework](https://img.shields.io/badge/framework-Expo%20%2B%20React%20Native-8E8E93?style=flat-square)](package.json)

</div>

---

## Overview

My Mail is an Android email client focused on a calm, polished interface and practical mail workflows. Its design language takes inspiration from Apple’s evolving Liquid Glass direction while using native Android rendering where available and a graceful fallback.

The project combines a React Native application layer with custom Kotlin modules for mail and glass rendering. It is designed around a local-first data layer, secure credential storage, and modular provider integrations.

> **Design principle:** clarity first, depth second. Glass effects should support hierarchy and legibility—not compete with the content.

## Highlights

- **Liquid Glass visual system** — custom native Android glass surfaces, adaptive light/dark themes, and a non-native fallback.
- **Mail workflows** — inbox, mailbox navigation, threaded message reading, composing, drafts, attachments, and message actions.
- **Provider architecture** — adapters for Gmail API, Microsoft Graph, and Exchange Web Services, plus direct mail connectivity through the native mail engine.
- **Local data** — SQLite-backed storage, caching, and synchronization services.
- **Security-minded storage** — account credentials and tokens use Expo SecureStore.
- **Productivity details** — contact-aware recipient entry, signatures, filters, notifications, background sync, and app lock.
- **Android delivery** — GitHub Actions workflows for development APK artifacts and tagged release builds.

Feature availability may depend on provider configuration, OAuth client setup, Android version, and build variant.

## Project architecture

| Layer | Responsibility |
|---|---|
| `src/screens/` | Main app, inbox, mailboxes, reader, compose, settings, onboarding |
| `src/components/` | Glass surfaces, sheets, message rows, attachment and contact UI |
| `src/services/` | Mail sync, provider adapters, notifications, updates, dispatch, caching |
| `src/db/` | Local SQLite persistence and database helpers |
| `src/store/` | Application state |
| `src/theme/` | Design tokens, typography, layout metrics, glass presets |
| `modules/angus-mail/` | Native Android mail engine |
| `modules/liquid-glass/` | Native Android Liquid Glass rendering module |
| `.github/workflows/` | Automated Android build and release workflows |

## Technology

- Expo SDK 58 and React Native 0.88
- TypeScript 6 and React 19
- Kotlin native Expo modules
- SQLite and SecureStore
- Reanimated, Gesture Handler and SVG
- Expo Notifications, Contacts, Document Picker and device APIs

Exact dependency versions are defined in `package.json` and locked in `package-lock.json`.

## Getting started

### Requirements

- Node.js compatible with the project’s Expo SDK and workflow configuration
- npm
- Android development environment for local native builds
- Java 17 for the repository Android Gradle workflows

### Install dependencies

```bash
npm ci
```

### Start the Expo development server

```bash
npx expo start
```

### Type-check the project

```bash
npx tsc --noEmit
```

This repository includes custom native Android modules. Expo Go alone is not sufficient for features that depend on those modules; use a compatible development build or the repository APK workflow.

## Android builds

### Development APK

1. Open the **Actions** tab.
2. Select **Build Android Dev Client APK**.
3. Choose **Run workflow**.
4. Select the required build variant.
5. Download the generated APK from workflow artifacts.

### Release APK

Create and push a version tag (for example, `v1.0.1`), or run **Build & Publish Android Release APK** manually from Actions.

Release signing requires Android signing secrets configured by the repository owner. Without a configured release keystore, the generated APK may not be suitable for installing over an existing app. Keep signing credentials private and backed up securely.

## Configuration and security

- Do not commit passwords, OAuth client secrets, access tokens, refresh tokens, keystores, or private signing material.
- Configure provider OAuth client IDs only as public client identifiers intended for the Android app. Never embed confidential client secrets.
- Use GitHub Actions secrets for CI signing material.
- Review Android permissions whenever device capabilities change.
- Report suspected vulnerabilities privately; do not publish credentials or exploit details in a public issue.

## Design direction

My Mail aims for a premium, restrained interface:

- Adaptive light and dark appearances
- Layered translucency with readable contrast
- Consistent typography and spacing
- Subtle motion, tactile feedback, and responsive sheets
- Native rendering where supported, with a considered fallback

The interface is inspired by Apple’s design language. **My Mail is an independent project and is not affiliated with or endorsed by Apple.**

## Project status

The repository currently contains a v1.0.0 release commit and Android build workflows. This README describes the source tree and configuration present in the repository; individual integrations may require additional setup and device testing.

## Licensing

The repository includes a root `LICENSE` file carrying the Expo / 650 Industries MIT notice. That notice should not be assumed to license every application file or bundled third-party asset. The project owner should confirm the provenance and applicable terms for original code, templates, fonts, icons, and other bundled resources before publishing or redistributing builds. See [LICENSE](LICENSE) and the asset notices supplied by their respective owners.

---

<div align="center">
**My Mail** · Designed for focus. Built for everyday email.
</div>
