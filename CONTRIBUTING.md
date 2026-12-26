# Contributing

Thank you for your interest in improving My Mail.

## Before making changes

1. Read the project guidance in `AGENTS.md`.
2. Inspect the existing implementation before introducing a new abstraction or dependency.
3. Keep changes focused and preserve current mail, storage, synchronization, and native-module behavior.
4. Check the Expo documentation for the exact SDK version before changing Expo or React Native APIs.

## Development checks

```bash
npm ci
npx tsc --noEmit
```

Run the relevant Android development build and test affected workflows on a physical device when possible. Changes involving native modules must be verified in a native development build—not only in Expo Go.

## Pull requests

- Explain the user-facing impact.
- List the files or modules changed.
- Include screenshots or a short recording for UI changes.
- Describe device, Android version, build variant, and test results.
- Call out migrations, permissions, and configuration changes.
- Never include credentials, private mail content, or personal information in commits or screenshots.
