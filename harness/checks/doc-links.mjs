// [R-DOC-02] 문서의 상대 링크가 실제 파일을 가리키는지.
import fs from 'node:fs';
import path from 'node:path';
import { docFiles, rel, result, stripFences } from '../lib/util.mjs';

// `[t](<path (with) parens>)`처럼 꺾쇠로 감싼 대상은 괄호·공백을 포함할 수 있다.
// 꺾쇠 안의 `>`·`<`는 CommonMark처럼 `\>`로 이스케이프해야 대상에 들어간다.
const LINK = /\[[^\]]*\]\((?:<((?:\\.|[^<>\\\n])+)>|([^)\s]+))(?:\s+"[^"]*")?\)/g;
const unescape = (s) => s.replace(/\\([!-/:-@[-`{-~])/g, '$1');

export default {
  id: 'doc-links',
  title: '문서 링크',
  run({ root, config }) {
    const out = result();
    let count = 0;
    for (const file of docFiles(root, config)) {
      const lines = stripFences(fs.readFileSync(file, 'utf8'));
      lines.forEach((line, i) => {
        for (const m of line.matchAll(LINK)) {
          const target = m[1] !== undefined ? unescape(m[1]) : m[2];
          if (/^(https?:|mailto:|#|computer:)/.test(target)) continue;
          count++;
          let clean;
          try {
            clean = decodeURI(target.split('#')[0]);
          } catch {
            out.errors.push(`${rel(root, file)}:${i + 1} 잘못된 퍼센트 인코딩 → ${target}`);
            continue;
          }
          const abs = path.resolve(path.dirname(file), clean);
          if (!fs.existsSync(abs)) out.errors.push(`${rel(root, file)}:${i + 1} 깨진 링크 → ${target}`);
        }
      });
    }
    out.notes.push(`상대 링크 ${count}개 확인`);
    return out;
  },
};
