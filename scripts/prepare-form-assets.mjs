import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Build-time only. Camera frames never reach these asset providers.
const dest = fileURLToPath(new URL('../public/form-assets-v1/', import.meta.url))
const source = [
  ['https://registry.npmjs.org/@tensorflow/tfjs/-/tfjs-4.22.0.tgz', {
    'package/dist/tf.min.js': '300dfae273d20b4046f46a06d735688f03675a807561e9bcb5f664eb2f3d2831'
  }],
  ['https://registry.npmjs.org/@tensorflow/tfjs-backend-wasm/-/tfjs-backend-wasm-4.22.0.tgz', {
    'package/dist/tf-backend-wasm.min.js': '691bbec0ef8b5a7f17f212e9c5d85832030f90d030b46e99acb4dea1fb16f009',
    'package/dist/tfjs-backend-wasm-simd.wasm': '77ebb28a6d34f371dbbf2086b7f2de8994acd8ea5a3cf1fa24d2c26c840cac7b',
    'package/dist/tfjs-backend-wasm-threaded-simd.wasm': 'c052228d4bef185c27bbe59a9e029570c78bbb9f08b3cb46b597851650373de2',
    'package/dist/tfjs-backend-wasm.wasm': '70a5d516060464e5269f01c74bac1772d6b8ab6cb612acf16b5cdaf61f78d892'
  }],
  ['https://www.kaggle.com/api/v1/models/google/movenet/tfJs/singlepose-lightning/4/download', {
    'model.json': 'c65a3447162efa0c42af29498a4b151f4415b36ff3ae6fae2b28a32e840dcbfb',
    'group1-shard1of2.bin': 'b42c3232bf13b0efc691d3f0693dd3fc74404f709b1deee0a271828af6dbbea2',
    'group1-shard2of2.bin': '8253ab965aa3122c08f331777ca395ce9ca19bb9e7cb278b99de1c46dbdeb6dc'
  }],
  ['https://raw.githubusercontent.com/tensorflow/tfjs/master/LICENSE', {
    'LICENSE.txt': 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30'
  }, true]
]
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const cached = (path, expected) => {
  try { return hash(readFileSync(path)) === expected } catch { return false }
}
mkdirSync(dest, { recursive: true })
const temp = mkdtempSync(join(tmpdir(), 'fitcoach-form-'))
try {
  for (const [url, entries, plain] of source) {
    const pending = Object.entries(entries).filter(([path, expected]) =>
      !cached(join(dest, path.split('/').at(-1)), expected))
    if (!pending.length) continue
    const archive = join(temp, 'download')
    execFileSync('curl', ['-fsSL', '--proto', '=https', '--proto-redir', '=https', '--retry', '2',
      '--max-time', '100', url, '-o', archive], { stdio: 'inherit' })
    for (const [path, expected] of pending) {
      const bytes = plain ? readFileSync(archive) :
        execFileSync('tar', ['-xOzf', archive, path], { maxBuffer: 16 * 1024 * 1024 })
      if (hash(bytes) !== expected) throw Error('Model asset checksum mismatch: ' + path)
      writeFileSync(join(dest, path.split('/').at(-1)), bytes, { mode: 0o644 })
    }
  }
  writeFileSync(join(dest, 'NOTICE.txt'), 'TensorFlow.js 4.22.0 and MoveNet SinglePose Lightning v4. Google, Apache 2.0.\nhttps://www.kaggle.com/models/google/movenet/tfJs/singlepose-lightning/4\n')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
