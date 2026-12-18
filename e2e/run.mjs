// اختبار المتصفح: node e2e/run.mjs  (يبني الموقع إن لم يكن مبنيًا ويشغّل vite preview)
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const PORT = 4179;
const URL = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS_DIR || 'e2e/shots';
mkdirSync(SHOTS, { recursive: true });
if (!existsSync('dist/index.html')) execSync('npx vite build', { stdio: 'inherit' });
const catalog = JSON.parse(readFileSync('src/data/catalog.json', 'utf8'));
const catName = (id) => catalog.find((c) => c.id === id).name;
const AR = '٠١٢٣٤٥٦٧٨٩';
const ar = (n) => String(n).replace(/\d/g, (d) => AR[d]);

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => String(d).includes(String(PORT)) && res());
  server.on('exit', () => rej(new Error('preview exited')));
  setTimeout(() => rej(new Error('preview timeout')), 20000);
});

let failed = 0;
const results = [];
async function test(name, fn) {
  try { await fn(); results.push(`✔ ${name}`); }
  catch (e) { failed++; results.push(`✘ ${name}\n   ${e.message.split('\n').slice(0,3).join(' | ')}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

const browser = await chromium.launch();

async function newPage(ctxOpts) {
  const ctx = await browser.newContext({ locale: 'ar-SA', ...ctxOpts });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => { failed++; results.push(`✘ خطأ في الصفحة: ${e.message}`); });
  await page.goto(URL);
  return page;
}

async function startPicked(page, ids) {
  await page.getByRole('button', { name: /^فردي/ }).click();
  await page.getByRole('button', { name: /أختار بنفسي/ }).click();
  await page.locator('.cat-card', { has: page.locator('strong', { hasText: new RegExp('^' + catName('08') + '$') }) }).click();
  await page.getByRole('button', { name: 'أختار الأسئلة' }).click();
  for (const id of ids) {
    const title = catalog.find((c) => c.id === '08').rounds.find((r) => r.id === id).title;
    await page.locator('.pick-list label', { hasText: title }).locator('input').check();
  }
  await page.getByRole('button', { name: 'ابدأ اللعب' }).click();
}

const catCard = (page, id) => page.locator('.cat-card', { has: page.locator('strong', { hasText: new RegExp('^' + catName(id) + '$') }) });
const found = (page) => page.locator('.slot.found').count();
const slotBox = async (page, r) => page.locator(`.slot[data-rank="${r}"]`).boundingBox();

async function checkLayout(page, label) {
  const b = {};
  for (let r = 1; r <= 10; r++) b[r] = await slotBox(page, r);
  for (let r = 1; r <= 5; r++) {
    assert(b[r].x + b[r].width <= b[r + 5].x + 1, `${label}: الرتبة ${r} ليست يسار الرتبة ${r + 5}`);
    assert(Math.abs(b[r].y - b[r + 5].y) < 2, `${label}: الرتبة ${r} و${r + 5} ليستا في نفس الصف`);
  }
  for (const r of [1, 2, 3, 4, 6, 7, 8, 9]) assert(b[r + 1].y > b[r].y, `${label}: الرتبة ${r + 1} ليست تحت ${r}`);
  // رقم البطاقة على يمينها
  const rank = await page.locator('.slot[data-rank="1"] .rank').boundingBox();
  assert(rank.x + rank.width > b[1].x + b[1].width - 50, `${label}: الرقم ليس على يمين البطاقة`);
}

for (const [label, opts] of [['جوال', { ...devices['iPhone 12'] }], ['كمبيوتر', { viewport: { width: 1280, height: 900 } }]]) {
  await test(`${label}: جلسة ٤ أسئلة تفتح السؤال الأول مباشرة واللوحة ٢×٥ بالترتيب الصحيح`, async () => {
    const page = await newPage(opts);
    await startPicked(page, ['08-08', '08-01', '08-02', '08-03']);
    await page.locator('.question h2').waitFor();
    assert((await page.locator('.q-count').innerText()).includes(`السؤال ${ar(1)} من ${ar(4)}`), 'رقم السؤال');
    assert((await page.locator('.slot.hidden').count()) === 10, 'عشر خانات مخفية');
    await checkLayout(page, label);
    await page.screenshot({ path: `${SHOTS}/${label}-start.png`, fullPage: true, animations: 'disabled' });
    await page.context().close();
  });
}

await test('تخطّي بعد إجابتين: الإجابات محفوظة، إلغاء التخطي، والتالي بلا حلول، والتحديث لا يرجّعه', async () => {
  const page = await newPage({ ...devices['iPhone 12'] });
  await startPicked(page, ['08-08', '08-01', '08-02', '08-03']);
  const input = page.getByPlaceholder('اكتب إجابتك…');
  const q1 = await page.locator('.question h2').innerText();
  await input.fill('أرقد'); await input.press('Enter');
  assert((await input.inputValue()) === '', 'الحقل لم يُفرّغ');
  assert(await input.evaluate((el) => el === document.activeElement), 'التركيز لم يرجع للحقل');
  await input.fill('أنام'); await input.press('Enter');
  assert((await found(page)) === 1, '«أرقد» ثم «أنام» يجب أن تبقى ١/١٠');
  assert((await page.locator('.mistakes i.x').count()) === 0, 'لا خصم على المكرر');
  await input.fill('هوت سبوت'); await input.press('Enter');
  assert((await found(page)) === 2, 'إجابتان');
  await page.screenshot({ path: `${SHOTS}/جوال-إجابتان.png`, fullPage: true, animations: 'disabled' });
  // إلغاء التخطي
  await page.getByRole('button', { name: /تخطّي السؤال/ }).click();
  await page.getByText('نتخطّى السؤال؟ إجاباتك محفوظة').waitFor();
  await page.screenshot({ path: `${SHOTS}/جوال-تأكيد-التخطي.png`, animations: 'disabled' });
  await page.getByRole('button', { name: 'نكمل' }).click();
  assert((await found(page)) === 2 && (await page.locator('.question h2').innerText()) === q1, 'الإلغاء غيّر الحالة');
  // تأكيد التخطي بنقر مزدوج
  await page.getByRole('button', { name: /تخطّي السؤال/ }).click();
  await page.getByRole('button', { name: 'تخطّي', exact: true }).dblclick();
  await page.locator('.q-count', { hasText: `السؤال ${ar(2)} من ${ar(4)}` }).waitFor();
  assert((await page.locator('.score').innerText()).includes(`✓ ${ar(2)} صح`), 'الإجابتان محفوظتان بعد التخطي');
  assert((await found(page)) === 0 && (await page.locator('.slot.hidden').count()) === 10, 'التالي فيه حلول سابقة');
  assert((await page.locator('.mistakes i.x').count()) === 0, 'الأخطاء لم تُصفّر');
  assert((await page.locator('.question h2').innerText()) !== q1, 'نفس السؤال');
  const q2 = await page.locator('.question h2').innerText();
  await page.reload();
  await page.locator('.question h2').waitFor();
  assert((await page.locator('.question h2').innerText()) === q2, 'التحديث رجّع سؤالًا آخر');
  assert((await page.locator('.score').innerText()).includes(`✓ ${ar(2)} صح`), 'الإجابات بعد التحديث');
  // تخطّي حتى النهاية
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: /تخطّي السؤال/ }).click();
    await page.getByRole('button', { name: 'تخطّي', exact: true }).click();
  }
  await page.getByText('خلصت أسئلة الجلسة').waitFor();
  assert(await page.getByRole('button', { name: 'سؤال جديد من نفس الفئات' }).isVisible(), 'زر سؤال جديد');
  await page.screenshot({ path: `${SHOTS}/جوال-نفاد.png`, fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'سؤال جديد من نفس الفئات' }).click();
  await page.locator('.q-count', { hasText: `السؤال ${ar(5)} من ${ar(5)}` }).waitFor();
  await page.getByRole('button', { name: /تخطّي السؤال/ }).click();
  await page.getByRole('button', { name: 'تخطّي', exact: true }).click();
  await page.getByRole('button', { name: 'إنهاء الجلسة' }).click();
  await page.locator('.final-score').waitFor();
  assert((await page.locator('.final').innerText()).includes('إجابة صحيحة') && !(await page.locator('.final').innerText()).includes('نقطة'), 'النتيجة الفردية فيها نقاط');
  const stats = await page.locator('.stats').innerText();
  assert(stats.includes(`${ar(5)}\nمتخطّاة`) || stats.includes(`${ar(5)} متخطّاة`), `الملخص: ${stats}`);
  await page.screenshot({ path: `${SHOTS}/جوال-النتيجة.png`, fullPage: true, animations: 'disabled' });
  await page.context().close();
});

await test('الخطأ الخامس: «انتهت الجولة» والباقي وردي «لم تكشف»', async () => {
  const page = await newPage({ viewport: { width: 1280, height: 900 } });
  await startPicked(page, ['08-08']);
  const input = page.getByPlaceholder('اكتب إجابتك…');
  await input.fill('ألعب أوفلاين'); await input.press('Enter');
  for (let i = 0; i < 5; i++) { await input.fill(`كلمة غلط ${i}`); await input.press('Enter'); }
  await page.locator('.round-end', { hasText: 'انتهت الجولة' }).waitFor();
  assert((await page.locator('.slot.missed').count()) === 9, 'تسع خانات وردية');
  assert((await page.locator('.slot.missed .tag', { hasText: 'لم تكشف' }).count()) === 9, 'وسم لم تكشف');
  assert(await input.isDisabled(), 'الإدخال لم يتوقف');
  assert(await page.getByRole('button', { name: 'عرض النتيجة' }).isVisible(), 'زر عرض النتيجة');
  await page.screenshot({ path: `${SHOTS}/كمبيوتر-انتهت.png`, fullPage: true, animations: 'disabled' });
  await page.context().close();
});

await test('فريقان يتناوبان، والفوز يظهر «كفو! جبتها كاملة»', async () => {
  const page = await newPage({ ...devices['Pixel 7'] });
  await page.getByRole('button', { name: /^فرق/ }).click();
  await page.getByRole('button', { name: 'التالي' }).click();
  await page.getByRole('button', { name: /أختار بنفسي/ }).click();
  await page.locator('.cat-card', { has: page.locator('strong', { hasText: new RegExp('^' + catName('08') + '$') }) }).click();
  await page.getByRole('button', { name: 'أختار الأسئلة' }).click();
  await page.locator('.pick-list label', { hasText: catalog[7].rounds[7].title }).locator('input').check();
  await page.getByRole('button', { name: 'ابدأ اللعب' }).click();
  const active = () => page.locator('.team-chip.active .t-name').innerText();
  const input = page.getByPlaceholder('اكتب إجابتك…');
  const a = await active();
  await input.fill('غلط واضح'); await input.press('Enter');
  const b = await active();
  assert(a !== b, 'الدور لم يتغير بعد الخطأ');
  await input.fill('غلط واضح'); await input.press('Enter');
  assert((await active()) === b, 'الدور تغير بعد خطأ مكرر');
  const answers = ['أعيد تشغيل الراوتر', 'بيانات الجوال', 'الواي فاي', 'أسأل أهل البيت', 'الأسلاك', 'الدعم', 'الفاتورة', 'هوت سبوت', 'أوفلاين', 'أنام'];
  for (const [i, t] of answers.entries()) {
    await input.fill(t); await input.press('Enter');
    if (i === 0) assert((await active()) === a, 'الدور لم يتغير بعد الصح');
  }
  await page.locator('.round-end', { hasText: 'كفو! جبتها كاملة' }).waitFor();
  assert((await page.locator('.slot.found .by').count()) === 10, 'رمز الفريق بجانب الإجابة');
  const toNum = (t) => Number(t.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const scores = await page.locator('.team-chip b').allInnerTexts();
  assert(scores.map(toNum).reduce((x, y) => x + y, 0) === 55, `مجموع نقاط الفرق ${scores}`);
  assert((await page.locator('.slot[data-rank="1"] .by b').innerText()) === '+١٠', 'نقاط الرتبة ١');
  assert((await page.locator('.slot[data-rank="10"] .by b').innerText()) === '+١', 'نقاط الرتبة ١٠');
  await page.screenshot({ path: `${SHOTS}/جوال-فرق-فوز.png`, fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'عرض النتيجة' }).click();
  await page.locator('.ranking').waitFor();
  await page.screenshot({ path: `${SHOTS}/جوال-ترتيب-الفرق.png`, fullPage: true, animations: 'disabled' });
  await page.context().close();
});

await test('العشوائي الكامل: تثبيت وتبديل ثم البدء', async () => {
  const page = await newPage({ viewport: { width: 1280, height: 900 } });
  await page.getByRole('button', { name: /^فردي/ }).click();
  await page.getByRole('button', { name: /عشوائي بالكامل/ }).click();
  const names = async () => page.locator('.cat-card strong').allInnerTexts();
  const first = await names();
  assert(first.length === 6, 'الاقتراح ٦ فئات');
  await page.locator('.cat-card').first().getByRole('button', { name: 'ثبّت' }).click();
  await page.getByRole('button', { name: /غيّر التشكيلة/ }).click();
  const second = await names();
  assert(second[0] === first[0], 'المثبّتة تغيّرت');
  await page.locator('.cat-card').nth(1).getByRole('button', { name: 'بدّل' }).click();
  const third = await names();
  assert(third[1] !== second[1] && third.length === 6, 'التبديل');
  await page.screenshot({ path: `${SHOTS}/كمبيوتر-عشوائي.png`, fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'ابدأ اللعب' }).click();
  await page.locator('.q-count', { hasText: `من ${ar(18)}` }).waitFor();
  await page.screenshot({ path: `${SHOTS}/كمبيوتر-سؤال.png`, fullPage: true, animations: 'disabled' });
  await page.context().close();
});

await test('اختيار الفئات: بحث وفلتر وتحديد الكل ومسح وتعطيل البدء', async () => {
  const page = await newPage({ ...devices['iPhone 12'] });
  await page.getByRole('button', { name: /^فردي/ }).click();
  await page.getByRole('button', { name: /أختار بنفسي/ }).click();
  assert((await page.locator('.cat-card').count()) === 36, '٣٦ بطاقة');
  assert(await page.getByRole('button', { name: 'فاجئني من اختياراتي' }).isDisabled(), 'البدء غير معطل');
  await page.getByRole('button', { name: 'دينيّة' }).click();
  assert((await page.locator('.cat-card').count()) === 1, 'فلتر دينية');
  await page.getByRole('button', { name: 'الكل', exact: true }).click();
  await page.getByPlaceholder('ابحث عن فئة…').fill('مسلسلات');
  assert((await page.locator('.cat-card').count()) >= 1, 'البحث');
  await page.getByPlaceholder('ابحث عن فئة…').fill('');
  await page.getByRole('button', { name: 'تحديد الكل' }).click();
  const n = await page.locator('.cat-card.on').count();
  assert(n >= 34, `تحديد الكل: ${n}`);
  await page.screenshot({ path: `${SHOTS}/جوال-الفئات.png`, animations: 'disabled' });
  await page.getByRole('button', { name: 'مسح الاختيار' }).click();
  assert((await page.locator('.cat-card.on').count()) === 0, 'المسح');
  await page.context().close();
});

await test('الوضع الليلي', async () => {
  const page = await newPage({ ...devices['iPhone 12'] });
  await startPicked(page, ['08-08']);
  await page.getByRole('button', { name: 'الوضع الليلي' }).click();
  const input = page.getByPlaceholder('اكتب إجابتك…');
  for (const t of ['أرقد', 'هوت سبوت', 'الفاتورة', 'غلط']) { await input.fill(t); await input.press('Enter'); }
  await page.screenshot({ path: `${SHOTS}/جوال-ليلي.png`, fullPage: true, animations: 'disabled' });
  await page.context().close();
});

await test('سؤال ورا سؤال: تختار الفئات وتضغط «ابدأ اللعب» ويجي السؤال على طول', async () => {
  const page = await newPage({ ...devices['iPhone 12'] });
  await page.getByRole('button', { name: /^فردي/ }).click();
  await page.getByRole('button', { name: /أختار بنفسي/ }).click();
  await catCard(page, '31').click();
  await catCard(page, '35').click();
  const bar = await page.locator('.bar-sum').innerText();
  assert(bar.includes('فردي') && bar.includes('سؤال ورا سؤال') && bar.includes('فئتين') && bar.includes('٦ أسئلة'), `الشريط: ${bar}`);
  await page.getByRole('button', { name: 'ابدأ اللعب' }).click();
  await page.locator('.question h2').waitFor();
  assert((await page.locator('.q-count').innerText()).includes(`السؤال ${ar(1)} من ${ar(6)}`), 'رقم السؤال');
  assert(/📖|🍿/.test(await page.locator('.cat-chip').innerText()), 'الفئة خارج الاختيار');
  await page.context().close();
});

await test('لوحة الفئات: فرق، اختيار خانة، الرجوع للوحة، التخطي، والتحديث', async () => {
  const page = await newPage({ ...devices['iPhone 12'] });
  await page.getByRole('button', { name: /^فرق/ }).click();
  await page.getByRole('button', { name: 'التالي' }).click();
  await page.getByRole('radio', { name: /لوحة الفئات/ }).click();
  assert((await page.getByRole('button', { name: /قيم عشوائي سريع/ }).count()) === 0, 'القيم السريع ظاهر في اللوحة');
  await page.getByRole('button', { name: /أختار بنفسي/ }).click();
  for (const id of ['08', '09', '10']) await catCard(page, id).click();
  assert((await page.locator('.bar-sum').innerText()).includes('لوحة'), 'الشريط ما يذكر اللوحة');
  await page.getByRole('button', { name: 'ابدأ اللعب' }).click();
  await page.locator('.bcols').waitFor();
  assert((await page.locator('.bcol').count()) === 3, 'ثلاث أعمدة');
  assert((await page.locator('button.cell').count()) === 9, 'تسع خانات');
  const picker1 = await page.locator('.board-hint b').innerText();
  await page.screenshot({ path: `${SHOTS}/جوال-لوحة.png`, fullPage: true, animations: 'disabled' });
  await page.locator('.bcol').nth(0).locator('button.cell').nth(1).click();
  await page.locator('.question h2').waitFor();
  assert((await page.locator('.q-count').innerText()).includes(`السؤال ${ar(1)} من ${ar(9)}`), 'رقم السؤال');
  assert(picker1.includes(await page.locator('.team-chip.active .t-name').innerText()), 'صاحب الدور غير المختار');
  const input = page.getByPlaceholder('اكتب إجابتك…');
  for (let i = 0; i < 5; i++) { await input.fill(`كلمة غلط ${i}`); await input.press('Enter'); }
  await page.getByRole('button', { name: 'رجوع للوحة' }).click();
  await page.locator('.bcols').waitFor();
  assert((await page.locator('button.cell').count()) === 8, 'الخانة ما انقفلت');
  assert((await page.locator('.cell.done.lost').count()) === 1, 'حالة الخانة');
  const picker2 = await page.locator('.board-hint b').innerText();
  assert(picker2 !== picker1, 'المختار ما تناوب');
  await page.locator('.bcol').nth(2).locator('button.cell').first().click();
  await page.getByRole('button', { name: /تخطّي السؤال/ }).click();
  await page.getByText('نتخطّى السؤال لكل الفرق؟ نقاطكم محفوظة').waitFor();
  await page.getByRole('button', { name: 'تخطّي', exact: true }).click();
  await page.locator('.bcols').waitFor();
  assert((await page.locator('button.cell').count()) === 7, 'التخطي');
  await page.reload();
  await page.locator('.bcols').waitFor();
  assert((await page.locator('button.cell').count()) === 7 && (await page.locator('.cell.done.skipped').count()) === 1, 'بعد التحديث');
  await page.screenshot({ path: `${SHOTS}/جوال-لوحة-بعد.png`, fullPage: true, animations: 'disabled' });
  await page.context().close();
});

await browser.close();
server.kill();
console.log(results.join('\n'));
console.log(failed ? `\n${failed} فشل` : '\nكل اختبارات المتصفح نجحت');
process.exit(failed ? 1 : 0);
