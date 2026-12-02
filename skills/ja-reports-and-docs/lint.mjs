#!/usr/bin/env node
// 日本語の文書から、check.md の 6 節が直す候補を 1 回で列挙する。
// 使い方: node lint.mjs <文書.md> [--outline]
// 当たった行は候補で、直すかは SKILL.md の 3 節で判断する。依存パッケージは無い。
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
if (!file) { console.error('使い方: node lint.mjs <文書.md> [--outline]'); process.exit(2); }
const outlineOnly = args.includes('--outline');
const lines = readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/);

// ---- 行の種類を決める（コードブロックと frontmatter は対象外） ----
const rows = [];
let fence = false, front = lines[0] === '---';
lines.forEach((raw, i) => {
  const n = i + 1;
  if (front) { if (i > 0 && raw === '---') front = false; return; }
  if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; return; }
  if (fence) return;
  const text = raw.replace(/`[^`]*`/g, '◆').replace(/\]\([^)]*\)/g, ']'); // コードと URL を伏せる
  let kind = 'prose';
  if (!raw.trim()) kind = 'blank';
  else if (/^\s*#/.test(raw)) kind = 'heading';
  else if (/^\s*\|/.test(raw)) kind = 'table';
  else if (/^\s*>/.test(raw)) kind = 'quote';
  else if (/^\s*([-*]|[0-9]+\.)\s/.test(raw)) kind = 'list';
  rows.push({ n, raw, text, kind });
});

// ---- 段落と文に分ける ----
const paras = [];           // {heading, sents:[{n,s}], kind}
let cur = null, heading = '(冒頭)';
for (const r of rows) {
  if (r.kind === 'heading') { heading = r.raw.replace(/^\s*#+\s*/, ''); cur = null; continue; }
  if (r.kind !== 'prose') { cur = null; continue; }
  if (!cur) { cur = { heading, sents: [], bold: 0, n: r.n }; paras.push(cur); }
  cur.bold += (r.text.match(/\*\*/g) || []).length / 2;
  for (const s of r.text.split(/(?<=[。！？])/)) if (s.trim()) cur.sents.push({ n: r.n, s: s.trim() });
}
const sents = paras.flatMap(p => p.sents);
const listRows = rows.filter(r => r.kind === 'list');

if (outlineOnly) {
  // 節ごとに最初の文だけを並べる。読み手がその節で最初に知りたいことと照合する（3.6）
  let last = null;
  for (const p of paras) {
    if (p.heading === last) continue;
    last = p.heading;
    console.log(`## ${p.heading}\n  L${p.sents[0]?.n}: ${p.sents[0]?.s ?? ''}`);
  }
  process.exit(0);
}

// ---- 検査 ----
const hits = [];
const hit = (n, code, frag, hint) => hits.push({ n, code, frag, hint });
const K = '[\\u4E00-\\u9FFF々]';   // 漢字
const each = (re, str, fn) => { for (const m of str.matchAll(re)) fn(m); };

const WORD_VERB = new RegExp(
  '動か|(?<![み' + K.slice(1, -1) + '])立て|起こ|当て|詰め|写[すし]|回[すし]|落と', 'g'); // 意味が複数ある動詞だけ。選ぶ、試す、直すなどは「硬さ」の割合で見る
const WORD_NOUN = new RegExp('(?<!' + K + ')(物|所|形|辺り)(?!' + K + ')|感じ', 'g');
const TYPE = /のは|ことを目的|定め|→|—|(もの|仕組み|ツール|スクリプト)(です|である)|分かったこと(です|である)|次のとおり/g;
const PREVIEW = /(次の|以下の)[^。]*(します|です|である|する)。$|(を|に)(示します|記載します|説明します|紹介します)。$/;
const WRITER = /作者|私|僕|自分は|手元|前回|今回|さっき/g;
const SELECT = /たところ|た(ため|ので)|ていたため|想定して|設けている|以前は|当初|事故|[0-9]+ ?(件|ファイル|GB|MB|分|秒|回)[^。]*確認|ためのもの|照らして|判断してください|例がある|ことがある/g;
const ORDER = /[代か]わり(に|として)|のではなく|ではな[いく]|でなく|とは違う|せず(に|、)|ないで、|従来は|これまでは|もともと|既定では|[だて]ったが、/g;
const KEITAI = /(です|ます|ました|ません|でした|ください|でしょう)[。！？]?$/;
const JOTAI = /(である|ている|ない|した|になる|する|れる|できる|だ)[。]$/;

// 語（表と箇条書きも対象）
for (const r of rows) {
  if (!['prose', 'list', 'table'].includes(r.kind)) continue;
  each(WORD_VERB, r.text, m => hit(r.n, '語-動詞', m[0], '文書の中で 2 つ以上の意味に使っていれば、意味ごとに一つに決まる語にする（3.1）'));
  each(WORD_NOUN, r.text, m => hit(r.n, '語-名詞', m[0], '指している対象の名前にする（3.1）'));
}
// 箇条書きのラベル
for (const r of listRows) {
  if (/^\s*([-*]|[0-9]+\.) (\*\*[^*]+\*\*|[^:：\s◆]{1,10})[:：]/.test(r.text))
    hit(r.n, '型-ラベル', r.text.trim().slice(0, 16), 'ラベルを外して文にするか、表にする（3.4）');
}
// 文ごと
const listSents = listRows.flatMap(r => r.text.replace(/^\s*([-*]|[0-9]+\.)\s/, '').split(/(?<=[。！？])/).filter(x => x.trim()).map(x => ({ n: r.n, s: x.trim() })));
for (const { n, s } of [...sents, ...listSents]) {
  const len = [...s].length, commas = (s.match(/、/g) || []).length;
  each(/[しりれけえ]、/g, s, m => {
    if (/[あで]り、/.test(s.slice(Math.max(0, m.index - 1), m.index + 2))) hit(n, '読点-言いさし', s.slice(Math.max(0, m.index - 6), m.index + 2), '「あり、」は文を分ける（3.5）');
    else hit(n, '読点-言いさし', s.slice(Math.max(0, m.index - 6), m.index + 2), '「〜して」に変えるか文を分ける（3.5）');
  });
  if (len <= 30) each(/(は|では|には|も)、/g, s, m => hit(n, '読点-主題', s.slice(0, m.index + m[0].length), '30 字以下の文なので読点を消す（3.5）'));
  each(/[をにの]、/g, s, m => hit(n, '読点-語順', s.slice(Math.max(0, m.index - 8), m.index + 2), '語順を変えて読点を消せるか確かめる（3.4、3.5）'));
  if (commas >= 3) hit(n, '読点-3つ以上', `読点 ${commas} 個: ${s.slice(0, 20)}…`, '文を分けるか、列挙を箇条書きに移す（3.5）');
  each(TYPE, s, m => hit(n, '型', m[0], '動作を述語にする。記号は語で書く（3.4）'));
  if (PREVIEW.test(s) && len <= 40) hit(n, '型-予告', s, '中身を予告するだけなら消して中身を書く（3.4）');
  each(/を持(ちます|つ。|っています|ちません)/g, s, m => hit(n, '型', m[0], '物を主語にした「〜を持つ」は「〜が入ります」「〜があります」にする（3.4）'));
  each(WRITER, s, m => hit(n, '書き手', m[0], '読み手にとっての意味に書き換えるか消す（3.7、3.8）'));
  each(SELECT, s, m => hit(n, '選別', m[0], '読み手の操作か判断を変えない文なら削る（1 節）'));
  each(/を(行[うっいえわ]|実施[しすで]|実行[しすで])|が可能(です|である|になり|となり)|することにより|ことが可能/g, s, m => {
    if (/を実行/.test(m[0]) && !/[一-鿿]{2}を実行/.test(s.slice(Math.max(0, m.index - 2), m.index + 4))) return;
    hit(n, '伸ばした述語', s.slice(Math.max(0, m.index - 6), m.index + m[0].length), '動詞 1 語にする（確認を行う→確認する、変更が可能です→変更できます）（3.4）'); });
  each(/[一-鿿]{2}させ(る|ます|て|た)|され(る|た)ように(設定|スケジュール)され/g, s, m =>
    hit(n, '使役と受身', m[0], '人に作業をさせる文でなければ「〜する」「〜されます」にする（3.4）'));
  each(/ない(わけ|とは(限|言|言い切))|なくはな|ないことはな|ざるを得な/g, s, m =>
    hit(n, '二重否定', m[0], '成り立つ条件と未確認の範囲に分けて書く（3.4）'));
  each(/(いくつか|幾つか|しばらく|多少|大幅に|かなり|早めに|近いうちに|数日|最近|適宜|適切に|問題なく|正常に)/g, s, m => {
    if (/[0-9０-９]/.test(s.slice(Math.max(0, m.index - 10), m.index + 24))) return;
    hit(n, '程度の語', m[0], '材料に数値や日付や確かめた内容があれば置き換える（1 節）'); });
  each(/させていただ|ございます|幸いです|いただけますと|いただければと|とよいでしょう|かと思います|してまいり/g, s, m =>
    hit(n, '丁寧さ', m[0], '「です」「ます」「してください」で足りる。頼むことは必須か任意かを言い切る（3.9）'));
  each(/の[^、。のはがをにで]{1,7}の[^、。のはがをにで]{1,7}の[^、。のはがをにで]{1,7}の?/g, s, m =>
    hit(n, '「の」の連続', m[0], '1 つを動詞にする（内容の確認の手順→内容を確認する手順）（3.4）'));
  { const causal = (s.match(/ので|ため、|ために|が、|けれど|ところ、/g) || []).length;
    if (causal >= 2) hit(n, '因果の重なり', `因果や逆接が ${causal} 個: ${s.slice(0, 18)}…`, '1 文の因果は 1 つまで。文を分けて接続詞で結ぶ（3.4）');
    else if (len > 70) hit(n, '長い文', `${len} 字: ${s.slice(0, 18)}…`, '60 字を超えている。用件が 2 つあれば文を分ける（3.4）'); }
  if (/^(これ|それ|この|その|上記|前述|こちら)/.test(s) && !/^(この (skill|文書|節|表|手順)|この(文書|節|表|手順|ツール|スクリプト|コマンド|ファイル|設定))/.test(s))
    hit(n, '指示語', s.slice(0, 14), '指している対象が直前の文に 1 つだけあるか確かめる。無ければ名前を書く（3.1）');
  each(ORDER, s, m => hit(n, '順番', m[0], '否定の側を消して誤解が起きないなら削る。残すなら置く位置を決める（3.6）'));
  each(/(?:は|が|も|では|には)、([^、。]{1,22}(?:たら|ると|れば|ので|ため|ところ|けれど|のに|ながら|たが|だが)、)/g, s, m =>
    hit(n, '語順-挿入', m[0], '主題と述語の間に節が挟まっている。節を文頭へ移すか、文を分ける（3.4）'));
}
// 段落ごと
const all = sents.filter(x => /[。]$/.test(x.s));
const nK = all.filter(x => KEITAI.test(x.s)).length, nJ = all.filter(x => !KEITAI.test(x.s) && JOTAI.test(x.s)).length;
const style = nK >= nJ ? '敬体' : '常体';
// 行ったことの後ろに理由だけの文が続く形（こうしました。こう考えたためです。）
for (const g of [...paras.map(p => p.sents), ...listRows.map(r => listSents.filter(x => x.n === r.n))])
  for (let i = 1; i < g.length; i++)
    if (/(ため|から)(です|である|でした)。$/.test(g[i].s) && !/(ため|から)(です|である|でした)。$/.test(g[i - 1].s))
      hit(g[i].n, '理由の後置', `${g[i - 1].s.slice(-12)} ${g[i].s.slice(0, 16)}`, '理由を前に置いて 1 文にする（〜なので〜しました）。前の文が長ければ、理由の文を先に書く（3.4）');
// 肯定の文と否定の文が隣り合う対。箇条書きの中の文も同じ行の中で見る
const NEG = /(ない|ません|なかった|ませんでした|未確認(です|である)?|不明(です|である)?)。$/;
const pairGroups = [...paras.map(p => p.sents), ...listRows.map(r => listSents.filter(x => x.n === r.n))];
for (const g of pairGroups) for (let i = 1, last = -1; i < g.length; i++) {
  const a = g[i - 1].s, b = g[i].s, na = NEG.test(a), nb = NEG.test(b);
  if (na === nb || /ください/.test(a + b) || last === i - 1) continue;
  last = i;
  const neg = na ? a : b;
  // 「〜ではない」で終わるか、両方の文の述語が同じ漢字のとき（分かった、分からない）だけを対とする
  const pred = x => (x.slice(-12).match(/[一-鿿](?=[^一-鿿]*$)/) || [''])[0];
  const copula = /(では|じゃ)(ない|ありません|なかった|ありませんでした)。$/.test(neg);
  if (!copula && !(pred(a) && pred(a) === pred(b))) continue;
  if ([...neg].length <= 40) hit(g[i - 1].n, '肯定と否定の対', `${a.slice(-14)} ${b.slice(0, 18)}`, '否定の文を消して読む。誤解が起きなければ消す。残すなら 3.6 の表の形に書き直す（3.6）');
}
for (const p of paras) {
  if (p.bold >= 2) hit(p.n, '太字', `太字 ${p.bold} 箇所`, '1 段落に 1 箇所までにする（3.4）');
  let run = [], masu = [];
  const flush = () => { if (run.length >= 3) hit(run[0].n, '言い切りの連続', `${run.length} 文: ${run[0].s.slice(0, 16)}…`, '理由、条件、結果の関係にある文をつなぐ。その前に載せない情報が残っていないか確かめる（1 節、3.4）'); run = []; };
  const flushM = () => { if (masu.length >= 3) hit(masu[0].n, '「します」の連続', `${masu.length} 文`, '主語を省くか、理由で前の文につなぐ（3.3、3.4）'); masu = []; };
  for (const x of p.sents) {
    const len = [...x.s].length;
    if (len <= 35 && !/(ので|ため|から)、?/.test(x.s)) run.push(x); else flush();
    if (/します。$/.test(x.s)) masu.push(x); else flushM();
    if (/[。]$/.test(x.s)) {
      const k = KEITAI.test(x.s), j = !k && JOTAI.test(x.s);
      if (style === '敬体' && j) hit(x.n, '文体', x.s.slice(-12), '敬体の文書に常体の文が混ざっている（3.9）');
      if (style === '常体' && k) hit(x.n, '文体', x.s.slice(-12), '常体の文書に敬体の文が混ざっている（3.9）');
    }
  }
  flush(); flushM();
}
const lead = paras[0];
if (lead && lead.heading === '(冒頭)' && lead.sents.length > 3) hit(lead.n, '冒頭', `${lead.sents.length} 文`, '冒頭は 3 文まで。ほかは後ろの節へ移す（2 節）');

// 述語の硬さ。漢語サ変（使用する）と和語の動詞（使う）の割合を数える。正規表現による近似
const SAHEN = /[一-鿿]{2,}(する|します|して|した|しま|でき|され|させ|し、|しな)/g;
const WAGO = /[一-鿿][ぁ-ん]{0,2}(う|く|ぐ|す|つ|ぬ|ぶ|む|る|います|きます|ります|えます|って|いて|んで|った|いた|んだ|えて|けて|めて|れて|せて)(?![ぁ-ん]*する)/g;
let nSahen = 0, nWago = 0;
for (const { n, s } of [...sents, ...listSents]) {
  const k = (s.match(SAHEN) || []).length;
  nSahen += k; nWago += (s.match(WAGO) || []).length;
  if (k >= 3) hit(n, '硬さ', `漢語サ変 ${k} 個: ${s.slice(0, 20)}…`, '意味が一つに決まる箇所は和語に戻す（使用する→使う、選択する→選ぶ、変更する→変える）（3.2）');
}
const stems = {};
for (const { s } of [...sents, ...listSents, ...rows.filter(r => r.kind === 'table').map(r => ({ s: r.text }))])
  for (const m of s.matchAll(/([一-鿿]{2})(?:する|します|して|した|でき|され)/g)) stems[m[1]] = (stems[m[1]] || 0) + 1;
for (const [w, c] of Object.entries(stems)) if (c >= 6) hit(1, '硬さ', `「${w}する」が ${c} 回`, '同じ漢語の述語が続いている。半分を和語にする（3.2）');
const rate = nSahen + nWago >= 15 ? Math.round(nSahen / (nSahen + nWago) * 100) : null;
if (rate !== null && rate > 45) hit(1, '硬さ', `漢語サ変の割合 ${rate}%`, '文書全体が硬い。意味が一つに決まる述語を和語に戻して 30〜40% にする（3.2）');
if (rate !== null && rate < 20 && rows.some(r => r.kind === 'heading')) hit(1, '硬さ', `漢語サ変の割合 ${rate}%`, '文書全体が話し言葉に寄っている。ソフトウェアの動作と操作を表す述語を意味の狭い語にする（3.2）');

for (const r of rows) if (r.kind === 'heading' && /(について|に関して)\s*$/.test(r.raw))
  hit(r.n, '見出し', r.raw.trim(), '「〜について」で終えずに、何をどうしたか、何が分かったかを書く（2 節）');
// ---- 出力 ----
hits.sort((a, b) => a.n - b.n || a.code.localeCompare(b.code));
for (const h of hits) console.log(`L${h.n}\t${h.code}\t${h.frag}\t${h.hint}`);
const count = {};
for (const h of hits) count[h.code] = (count[h.code] || 0) + 1;
console.log(`\n文体: ${style}（敬体 ${nK} 文、常体 ${nJ} 文）  文 ${sents.length}  候補 ${hits.length}`);
if (rate !== null) console.log(`漢語サ変の割合 ${rate}%（人が書いた README 6 本は 31〜42%）`);
console.log(Object.entries(count).map(([k, v]) => `${k} ${v}`).join(' / ') || '候補なし');
