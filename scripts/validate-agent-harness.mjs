import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const skills = [
  'mobile-design-ux',
  'git-workflow',
  'mobile-app-verification',
  'react-native-mobile-engineering',
];
const requiredFiles = [
  'AGENTS.md',
  '.openskills/README.md',
  'docs/agent-harness.md',
  'docs/android-verification.md',
  ...skills.map(skill => `.openskills/skills/${skill}/SKILL.md`),
];

const failures = [];
for (const file of requiredFiles) {
  if (!existsSync(resolve(root, file))) failures.push(`missing ${file}`);
}

for (const skill of skills) {
  const path = resolve(root, `.openskills/skills/${skill}/SKILL.md`);
  if (!existsSync(path)) continue;
  const content = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  if (!content.startsWith('---\n')) failures.push(`${skill}: missing YAML frontmatter`);
  if (!content.includes(`name: ${skill}`)) failures.push(`${skill}: incorrect name`);
  if (!content.includes('description:')) failures.push(`${skill}: missing description`);
  if (!/when to (load|use)/i.test(content)) failures.push(`${skill}: missing activation guidance`);
  if (/Next\.js|Playwright|browser-only|landing\/src/i.test(content)) {
    failures.push(`${skill}: contains Landing/browser-only guidance`);
  }
}

const agents = existsSync(resolve(root, 'AGENTS.md'))
  ? readFileSync(resolve(root, 'AGENTS.md'), 'utf8')
  : '';
for (const skill of skills) {
  if (!agents.includes(`.openskills/skills/${skill}/SKILL.md`)) {
    failures.push(`AGENTS.md does not reference ${skill}`);
  }
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}

console.log(`ok mobile agent harness (${skills.length} skills)`);
