// يصدّر بيانات الجولات كاملة إلى public/Top10-Rounds.json (ملف تحرير ومراجعة، لا يُستخدم وقت اللعب)
import { writeFileSync, mkdirSync } from 'node:fs';
import { CATEGORIES, ROUNDS } from '../src/data';

mkdirSync('public', { recursive: true });
const out = {
  title: 'توب 10 | النسخة السعودية',
  generated: new Date().toISOString().slice(0, 10),
  categories: CATEGORIES.map((c) => ({ id: c.id, name: c.name, icon: c.icon, filters: c.filters, rounds: c.roundIds })),
  rounds: ROUNDS,
};
writeFileSync('public/Top10-Rounds.json', JSON.stringify(out, null, 1));
console.log(`صُدّرت ${ROUNDS.length} جولة في ${CATEGORIES.length} فئة → public/Top10-Rounds.json`);
