import re, sys
p = 'frontend/src/features/client-particulier/client-particulier.css'
css = open(p, encoding='utf-8').read()

# Replace palette variables and key colors
repls = {
    # light vars
    "--cp-bg: #f4f1e9;": "--cp-bg: #f3f6fb;",
    "--cp-surface: #fffdf8;": "--cp-surface: #ffffff;",
    "--cp-surface-2: #f7f2e8;": "--cp-surface-2: #eef3fa;",
    "--cp-surface-3: #efe8da;": "--cp-surface-3: #e4ebf5;",
    "--cp-ink: #1c2b24;": "--cp-ink: #182230;",
    "--cp-ink-soft: #3e4f46;": "--cp-ink-soft: #425266;",
    "--cp-muted: #6f7b73;": "--cp-muted: #6b7c90;",
    "--cp-line: #e3dccd;": "--cp-line: #dde5ef;",
    "--cp-line-strong: #cfc5b2;": "--cp-line-strong: #c8d5e3;",
    "--cp-primary: #16594a;": "--cp-primary: #1d4ed8;",
    "--cp-primary-dark: #0d3d32;": "--cp-primary-dark: #1e3a8a;",
    "--cp-primary-soft: #e4f0ea;": "--cp-primary-soft: #e8effc;",
    "--cp-accent: #b97a2c;": "--cp-accent: #2563eb;",
    "--cp-accent-soft: #f7e8d2;": "--cp-accent-soft: #dbeafe;",
    "--cp-ok: #2c7a58;": "--cp-ok: #1d4ed8;",
    "--cp-ok-soft: #e4f2ea;": "--cp-ok-soft: #e8effc;",
    "--cp-warn: #a9741f;": "--cp-warn: #475569;",
    "--cp-warn-soft: #fbf0da;": "--cp-warn-soft: #eef2f7;",
    "--cp-danger: #a94338;": "--cp-danger: #dc2626;",
    "--cp-danger-soft: #fae8e4;": "--cp-danger-soft: #feecec;",
    # dark vars
    "--cp-primary: #7cc6a7;": "--cp-primary: #93c5fd;",
    "--cp-primary-dark: #0d3d32;": "--cp-primary-dark: #1e3a8a;",
    "--cp-primary-soft: rgba(124, 198, 167, 0.14);": "--cp-primary-soft: rgba(147, 197, 253, 0.16);",
    "--cp-accent: #e2ad68;": "--cp-accent: #93c5fd;",
    "--cp-accent-soft: rgba(226, 173, 104, 0.15);": "--cp-accent-soft: rgba(147, 197, 253, 0.16);",
    "--cp-ok: #74c79f;": "--cp-ok: #93c5fd;",
    "--cp-ok-soft: rgba(116, 199, 159, 0.14);": "--cp-ok-soft: rgba(147, 197, 253, 0.16);",
    "--cp-warn: #e0b15c;": "--cp-warn: #cbd5e1;",
    "--cp-warn-soft: rgba(224, 177, 92, 0.14);": "--cp-warn-soft: rgba(203, 213, 225, 0.14);",
    "--cp-danger: #e08c82;": "--cp-danger: #fca5a5;",
    "--cp-danger-soft: rgba(224, 140, 130, 0.14);": "--cp-danger-soft: rgba(252, 165, 165, 0.14);",
}
for old,new in repls.items():
    css = css.replace(old, new)

# Generic green/brown/yellow hex replacements that remain
generic = {
    '#12473b': '#1e40af', '#0c352b': '#1e3a8a', '#0a2a23': '#172554',
    '#16594a': '#1d4ed8', '#1d6b56': '#2563eb', '#1a6553': '#2563eb',
    '#1d7360': '#2563eb', '#2c8a6e': '#3b82f6', '#124a3c': '#1e40af',
    '#145646': '#1d4ed8', '#2c7a58': '#1d4ed8', '#3f5f33': '#334155',
    '#5d7f4e': '#64748b',
    '#e6b978': '#93c5fd', '#f0c789': '#bfdbfe', '#e8dcc6': '#dbeafe',
    '#f6e7cd': '#eff6ff', '#fff3dd': '#dbeafe', '#fff8ea': '#eff6ff',
    '#f6efdf': '#eff6ff', '#fffaf1': '#f8fbff', '#fffdf6': '#ffffff',
    '#f8f4e9': '#f8fbff',
    '#b97a2c': '#2563eb', '#8a5317': '#1d4ed8', '#a96720': '#334155',
    '#c98b3e': '#3b82f6', '#a9741f': '#475569',
    '#23301f': '#1e3a8a',
}
for old,new in generic.items():
    css = css.replace(old, new)

# Selection color
css = css.replace('rgba(22, 89, 74, 0.18)', 'rgba(29, 78, 216, 0.18)')
# sidebar hover/borders from gold to blue-white
css = css.replace('rgba(230, 185, 120, 0.26)', 'rgba(147, 197, 253, 0.30)')
css = css.replace('rgba(230, 185, 120, 0.24)', 'rgba(147, 197, 253, 0.24)')
css = css.replace('rgba(230, 185, 120, 0.08)', 'rgba(147, 197, 253, 0.10)')
css = css.replace('rgba(230, 185, 120, 0.18)', 'rgba(147, 197, 253, 0.20)')
css = css.replace('rgba(230, 185, 120, 0.5)', 'rgba(147, 197, 253, 0.55)')
css = css.replace('rgba(185, 122, 44, 0.16)', 'rgba(96, 165, 250, 0.20)')
# active nav shadow
css = css.replace('box-shadow: inset 3px 0 0 #93c5fd;', 'box-shadow: inset 3px 0 0 #ffffff;')
# nav count active
css = css.replace('background: #dbeafe; color: #1e3a8a;', 'background: #ffffff; color: #1e3a8a;')
# hero gradient - make blue
css = css.replace('linear-gradient(140deg, #2563eb, #1e40af)', 'linear-gradient(140deg, #2563eb, #1e40af)')
css = css.replace('linear-gradient(115deg, #1e40af 0%, #1d4ed8 55%, #2563eb 100%)', 'linear-gradient(115deg, #1e3a8a 0%, #1d4ed8 55%, #2563eb 100%)')
# provider avatar alt (brown) -> blue variant
css = css.replace('background: linear-gradient(140deg, #2563eb, #1d4ed8);', 'background: linear-gradient(140deg, #2563eb, #1d4ed8);')
# profile avatar
css = css.replace('background: linear-gradient(140deg, #2563eb, #1e40af); color: #eff6ff;', 'background: linear-gradient(140deg, #2563eb, #1e40af); color: #ffffff;')
# danger button
css = css.replace('background-color: #a94338;', 'background-color: #dc2626;')
css = css.replace('rgba(169, 67, 56, 0.98), rgba(139, 51, 43, 0.98)', 'rgba(220, 38, 38, 0.98), rgba(185, 28, 28, 0.98)')

open(p, 'w', encoding='utf-8').write(css)
print('ok')
