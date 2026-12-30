const fs = require('node:fs');
const path = require('node:path');
const tokens = JSON.parse(fs.readFileSync('design/tokens.json', 'utf8'));
const camel = value => value.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const cssVars = (theme) => Object.entries(tokens.color[theme]).map(([key, value]) => `  --ds-${key}: ${value};`).join('\n');
const css = `/* Generated from design/tokens.json by npm run design:tokens. */
:root {
${cssVars('light')}
  --ds-radius-sm: ${tokens.radius.sm}px;
  --ds-radius-md: ${tokens.radius.md}px;
  --ds-radius-lg: ${tokens.radius.lg}px;
  --ds-radius-xl: ${tokens.radius.xl}px;
  --ds-radius-pill: ${tokens.radius.pill}px;
  --ds-space-xs: ${tokens.space.xs}px;
  --ds-space-sm: ${tokens.space.sm}px;
  --ds-space-md: ${tokens.space.md}px;
  --ds-space-lg: ${tokens.space.lg}px;
  --ds-space-xl: ${tokens.space.xl}px;
  --ds-font-ui: "${tokens.type.ui}", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --ds-font-data: "${tokens.type.data}", ui-monospace, Consolas, monospace;
  --ds-size-caption: ${tokens.type.size.caption}px;
  --ds-size-label: ${tokens.type.size.label}px;
  --ds-size-body: ${tokens.type.size.body}px;
  --ds-size-title: ${tokens.type.size.title}px;
  --ds-size-metric: ${tokens.type.size.metric}px;
}
body.dark-mode {
${cssVars('dark')}
}
`;
fs.writeFileSync('static/design-tokens.css', css);
const native = `// Generated from design/tokens.json by npm run design:tokens. Do not edit by hand.
export const designTokens = ${JSON.stringify(tokens, null, 2)} as const;
`;
fs.mkdirSync('mobile/lib', { recursive: true });
fs.writeFileSync('mobile/lib/design-tokens.ts', native);
console.log('generated static/design-tokens.css and mobile/lib/design-tokens.ts');
