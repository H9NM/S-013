# One-time import of the round index (فهرس الجولات) from the prompt file into catalog.json
import json, re, sys
src, out = sys.argv[1], sys.argv[2]
lines = open(src, encoding='utf-8').read().split('\n')
start = next(i for i, l in enumerate(lines) if l.strip() == 'فهرس الجولات')
cats = []
for l in lines[start+1:]:
    l = l.strip()
    if not l: continue
    m = re.match(r'^\d+\.\s+(.*?)\s+\[(\d\d)-(\d\d)\]$', l)
    if m:
        cats[-1]['rounds'].append({'id': f'{m.group(2)}-{m.group(3)}', 'title': m.group(1).strip()})
        continue
    m = re.match(r'^(.*?)\s+•\s+(\d+)\s+جول', l)
    if m:
        cats.append({'name': m.group(1).strip(), 'declared': int(m.group(2)), 'rounds': []})
for i, c in enumerate(cats):
    c['id'] = f'{i+1:02d}'
    assert all(r['id'].startswith(c['id'] + '-') for r in c['rounds']), c['name']
    assert len(c['rounds']) == c['declared'], (c['name'], len(c['rounds']))
json.dump(cats, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(cats), sum(len(c['rounds']) for c in cats))
