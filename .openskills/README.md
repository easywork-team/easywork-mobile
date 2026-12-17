# EasyWork Mobile OpenSkills

This directory is the source of the project-local, OpenSkills-compatible skills used by AI coding agents in `mobile/app`. Each skill is a folder containing a `SKILL.md` with YAML frontmatter. The structure follows the Landing EAS-6 harness while replacing browser and Next.js guidance with React Native Android workflows.

## Sources and identifiers

- `mobile-design-ux`: mobile hierarchy, responsive layout, accessibility, forms, states, and visual review.
- `git-workflow`: safe repository, staging, commit, and push practices for mobile work.
- `mobile-app-verification`: repeatable build, ADB interaction, responsive-device, and logcat verification.
- `react-native-mobile-engineering`: React Native 0.85, React Navigation, TypeScript, state, async, testing, and Android practices.

The canonical source declaration is the set of folders under `.openskills/skills`. Do not edit generated copies first.

## Reproducible installation

OpenSkills 1.5.0 was used to validate this workflow. From `mobile/app` on Windows CMD:

```bat
npx openskills install ./.openskills/skills --universal --yes
npx openskills sync --yes
npx openskills sync --yes --output .agent/AGENTS.md
npm run harness:validate
```

The install command creates or refreshes `.agent/skills`. The sync commands update the OpenSkills table in `AGENTS.md` and create `.agent/AGENTS.md` for compatible runtimes. These compatibility outputs do not guarantee automatic loading in every agent.

Agents without OpenSkills integration can read `AGENTS.md` and the relevant `.openskills/skills/<identifier>/SKILL.md` directly. User-global installation is optional and must not be committed. A clean clone needs Node.js 22.11 or newer and network access the first time `npx` resolves OpenSkills.

After changing a source skill, repeat install, both sync commands, and `npm run harness:validate`.
