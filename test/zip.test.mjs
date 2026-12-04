import test from 'node:test'
import assert from 'node:assert'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { makeZip } from '../src/zip.mjs'

test('zip with more than 65535 entries opens with every entry', () => {
  const mtime = new Date(2026, 0, 1), data = Buffer.from('x')
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zip-')), 'a.zip')
  fs.writeFileSync(f, makeZip(Array.from({ length: 65623 }, (_, i) => ({ name: i + '.md', data, mtime }))))
  const out = execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(len(z.namelist()),z.read("65622.md").decode())', f])
  assert.equal(out.toString().trim(), '65623 x')
  fs.rmSync(path.dirname(f), { recursive: true })
})
