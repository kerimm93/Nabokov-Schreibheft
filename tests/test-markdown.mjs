import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const code=html.split('// BEGIN readable Notion Markdown')[1].split('// END readable Notion Markdown')[0];
const context=vm.createContext({});
vm.runInContext(code,context);
const render=context.noteMarkdown;
assert.equal(render('## Transkription\n\n<b>Draft</b>\n\n<i>Text</i>'),'<h3>Transkription</h3>\n<p><strong>Draft</strong></p>\n<p><em>Text</em></p>');
assert.equal(render('- <code>scan.png</code>\n- **Text**'),'<ul>\n<li><code>scan.png</code></li>\n<li><strong>Text</strong></li>\n</ul>');
assert.equal(render('1. eins\n2. zwei\n\n> Zitat'),'<ol>\n<li>eins</li>\n<li>zwei</li>\n</ol>\n<blockquote>Zitat</blockquote>');
assert.equal(render('Absatz\nweitere Zeile'),'<p>Absatz<br>weitere Zeile</p>');
assert.equal(render('\x60\x60\x60js\n<a onclick="bad()">\n\x60\x60\x60'),'<pre><code>&lt;a onclick=&quot;bad()&quot;&gt;</code></pre>');
for(const payload of ['<script>alert(1)</script>','<img src=x onerror=alert(1)>','<svg onload=alert(1)>','<b onclick="bad()">Text</b>','**<iframe src="evil">**','[x](javascript:alert(1))','<code><img src=x></code>','<b><i>ok</i></b>']){
 const result=render(payload);
 assert.doesNotMatch(result,/<(?:script|img|svg|iframe|a|b\s)\b/i);
 assert.doesNotMatch(result,/<[^>]*\son(?:load|error|click)\s*=/i);
}
assert.equal(render('<b><i>ok</i></b>'),'<p><strong><em>ok</em></strong></p>');
assert.equal(render('<code>a & b</code>'),'<p><code>a &amp; b</code></p>');
// Intraword underscores and complete URLs are literal, not emphasis delimiters.
for(const literal of [
 'https://example.com/my_notes/draft_one',
 'https://example.com/_draft_/__one__?q=a_b_c',
 'my_notes_draft_one.md',
 'my__notes__draft',
 'größer_als_klein',
 '日本語_ノート_番号',
 'file_2024_08_31.png',
 'https://example.com/path?a=one_two&b=three_four'
]){
 const escaped=literal.replace(/&/g,'&amp;');
 assert.equal(render(literal),'<p>'+escaped+'</p>');
}
assert.equal(render('_kursiv_ und __fett__.'),'<p><em>kursiv</em> und <strong>fett</strong>.</p>');
assert.equal(render('(_kursiv_), __fett__!'),'<p>(<em>kursiv</em>), <strong>fett</strong>!</p>');
assert.equal(render('**https://example.com/my_notes/draft_one**'),'<p><strong>https://example.com/my_notes/draft_one</strong></p>');
assert.equal(render('_ nicht formatiert_'),'<p>_ nicht formatiert_</p>');
console.log('PASS: headings, inline Notion tags, lists, paragraphs, code and injection protection');
