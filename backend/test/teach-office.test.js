import { describe, expect, it } from 'vitest';
import { officeFault } from '../src/teach/office.js';
import { writeZip } from '../src/teach/zip.js';

// The safety look of 2 January 2027: Word, PowerPoint and Excel files inside a skill from somebody else, made to harm.
const office = (parts) => writeZip(Object.entries({ '[Content_Types].xml': '<Types/>', ...parts }).map(([name, data]) => ({ name, data })));
const AWAY = /gets something from elsewhere/; const INSIDE = /a program or another file/; const SHUT = /cannot be opened/;
const quick = (f) => { const t = performance.now(); const out = f(); expect(performance.now() - t).toBeLessThan(3000); return out; };
const many = (bit) => bit.repeat(Math.floor(4_900_000 / bit.length));

describe('an Office file from outside', () => {
  it('cannot hang him: five million letters of tags that never end', () => {
    for (const [name, bit] of [['_rels/.rels', '<Relationship '], ['_rels/.rels', '<Relationship a="'], ['word/document.xml', '<w:instrText '], ['word/document.xml', ' w:instr="'], ['xl/workbook.xml', '<f '], ['word/a.xml', '<!--'], ['word/b.xml', '<![CDATA['], ['xl/c.xml', 'DDE|'], ['word/d.xml', '&#']]) quick(() => officeFault(office({ [name]: many(bit) })));
    quick(() => officeFault(office({ '_rels/.rels': `<Relationship ${'a'.repeat(4_900_000)}` })));
  }, 60_000);

  it('a command that is hidden is found all the same', () => {
    for (const x of ['<w:instrText>DDEAUTO c:\\x</w:instrText>', '<w:instrText><![CDATA[DDEAUTO c:\\x]]></w:instrText>', '<w:instrText>DDE<!-- x -->AUTO x</w:instrText>', '<q:instrText>DDEAUTO x</q:instrText>', '<w:instrText>DD</w:instrText><w:instrText>EAUTO x</w:instrText>', '<instrText>&#68;DEAUTO x</instrText>', '<w:fldSimple q:instr="INCLUDEPICTURE x"/>']) expect(officeFault(office({ 'word/document.xml': x })), x).toMatch(AWAY);
    expect(officeFault(office({ 'other/place.xml': '<w:instrText>DDEAUTO x</w:instrText>' }))).toMatch(AWAY);
    for (const x of ['<f>WEBSERVICE("x")</f>', '<x:f>WEBSERVICE("x")</x:f>', '<x:f><![CDATA[cmd|\' /c calc\'!A0]]></x:f>']) expect(officeFault(office({ 'xl/worksheets/sheet1.xml': x })), x).toMatch(AWAY);
  });

  it('what a link is counts, not what the file is called; an odd file is refused whole', () => {
    const T = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'; const rel = (type, more = '') => office({ 'word/_rels/document.xml.rels': `<Relationships><Relationship Id="a" Type="${T}/${type}" Target="nice.xml"${more}/></Relationships>` });
    for (const t of ['vbaProject', 'oleObject', 'externalLink', 'control', 'connections', 'package']) expect(officeFault(rel(t)), t).toMatch(INSIDE);
    expect(officeFault(rel('attachedTemplate', ' TargetMode="External"'))).toMatch(AWAY);
    expect(officeFault(office({ 'word/_rels/document.xml.rels': '<Relationship Id="<" TargetMode="External" Target="http://x.test/"/>' }))).toMatch(SHUT);
    expect(officeFault(office({ 'word/document.xml': '<!DOCTYPE a [<!ENTITY x "DDE">]><w:instrText>&x;</w:instrText>' }))).toMatch(SHUT);
    expect(officeFault(office({ '[Content_Types].xml': '<Types><Override ContentType="application/vnd.ms-word.document.macroEnabled.main+xml"/></Types>' }))).toMatch(INSIDE);
  });

  it('good files pass', () => {
    const T = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    expect(officeFault(office({ '_rels/.rels': `<Relationships><Relationship Id="a" Type="${T}/officeDocument" Target="word/document.xml"/></Relationships>`, 'word/_rels/document.xml.rels': `<Relationships xmlns="x"><Relationship Id="b" Type="${T}/hyperlink" Target="https://example.org/a?b=1" TargetMode="External"/><Relationship Id="c" Type="${T}/styles" Target="styles.xml"/></Relationships>`, 'word/document.xml': '<!-- made by me --><w:p><w:instrText xml:space="preserve"> PAGE </w:instrText></w:p>', 'xl/worksheets/sheet1.xml': '<f>SUM(A1:A3)</f>' }))).toBe(null);
  });
});
